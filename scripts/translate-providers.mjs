/**
 * 句子翻译上游（供 scripts/serve.mjs 的 /api/translate 本机代理调用）。
 * 支持两个方向：英文 → 中文（简体 zh-CN / 繁体 zh-TW）与中文（zh-CN / zh-TW）→ 英文。
 * 依次尝试多个免费上游，任意一个成功即返回 { translation, provider }。
 * 注意：只把待翻译的句子文本发往翻译服务，不上传音频；涉密会议请勿使用。
 */

const LANG_ALIASES = {
  en: 'en',
  'zh-cn': 'zh-CN',
  'zh-hans': 'zh-CN',
  zh: 'zh-CN',
  'zh-tw': 'zh-TW',
  'zh-hant': 'zh-TW',
  'zh-hk': 'zh-TW',
};

function resolveLang(value, fallback) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return fallback;
  if (raw.startsWith('en-')) return 'en';
  return LANG_ALIASES[raw] || fallback;
}

/** 翻译目标语言别名归一化（zh-Hans → zh-CN，en-US → en；缺省 zh-CN）。 */
function normalizeTarget(to) {
  return resolveLang(to, 'zh-CN');
}

/** 翻译源语言别名归一化（zh-Hans → zh-CN，zh-Hant / zh-HK → zh-TW，en-US → en；缺省 en）。 */
function normalizeSource(from) {
  return resolveLang(from, 'en');
}

function cleanText(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchWithTimeout(fetchImpl, url, options = {}, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** 上游 1/2：Google 公开翻译端点（dict-chrome-ex 单段；gtx 多段）。 */
async function viaClients5(text, from, to, fetchImpl, timeoutMs) {
  const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${encodeURIComponent(from)}&tl=${encodeURIComponent(to)}&q=${encodeURIComponent(text)}`;
  const res = await fetchWithTimeout(fetchImpl, url, {}, timeoutMs);
  if (!res.ok) throw new Error(`clients5 HTTP ${res.status}`);
  const data = await res.json();
  const parts = [];
  const collect = (node) => {
    if (typeof node === 'string') parts.push(node);
    else if (Array.isArray(node)) for (const item of node) collect(item);
  };
  collect(data);
  const translation = cleanText(parts.join(''));
  if (!translation) throw new Error('clients5 empty translation');
  return translation;
}

async function viaGtx(text, from, to, fetchImpl, timeoutMs) {
  const url = `https://translate.google.com/translate_a/single?client=gtx&sl=${encodeURIComponent(from)}&tl=${encodeURIComponent(to)}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetchWithTimeout(fetchImpl, url, {}, timeoutMs);
  if (!res.ok) throw new Error(`gtx HTTP ${res.status}`);
  const data = await res.json();
  const segments = Array.isArray(data?.[0]) ? data[0] : [];
  const translation = cleanText(segments.map((seg) => (Array.isArray(seg) ? seg[0] || '' : '')).join(''));
  if (!translation) throw new Error('gtx empty translation');
  return translation;
}

async function viaMyMemory(text, from, to, fetchImpl, timeoutMs) {
  const pair = `${from}|${to}`;
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(pair)}`;
  const res = await fetchWithTimeout(fetchImpl, url, {}, timeoutMs);
  if (!res.ok) throw new Error(`mymemory HTTP ${res.status}`);
  const data = await res.json();
  const raw = data?.responseData?.translatedText;
  if (typeof raw !== 'string' || /MYMEMORY WARNING|QUOTA/i.test(raw)) throw new Error('mymemory quota or invalid response');
  const translation = cleanText(raw);
  if (!translation) throw new Error('mymemory empty translation');
  return translation;
}

const PROVIDERS = [
  ['google-clients5', viaClients5],
  ['google-gtx', viaGtx],
  ['mymemory', viaMyMemory],
];

/**
 * @param {string} text 待翻译文本（英文或中文句子）
 * @param {{from?:string,to?:string,fetchImpl?:Function,timeoutMs?:number}} [options]
 * @returns {Promise<{translation:string, provider:string}>}
 */
export async function translateText(text, options = {}) {
  const source = cleanText(text);
  if (!source) throw new Error('Empty text');
  if (source.length > 2000) throw new Error('Text too long (max 2000 characters)');
  const from = normalizeSource(options.from);
  const to = normalizeTarget(options.to);
  const fetchImpl = options.fetchImpl || fetch;
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 6000;
  const errors = [];
  for (const [name, fn] of PROVIDERS) {
    try {
      const translation = await fn(source, from, to, fetchImpl, timeoutMs);
      return { translation, provider: name };
    } catch (err) {
      errors.push(`${name}: ${err?.message || err}`);
    }
  }
  throw new Error(`All translation providers failed (${errors.join('; ')})`);
}

export { normalizeTarget, normalizeSource };
