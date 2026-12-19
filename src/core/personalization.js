/**
 * 个性化翻译核心（纯函数，无 DOM 依赖）：
 * - 场合风格预设（标准 / 商务 / 学术 / 生活）
 * - 个人语料库解析（句对 / 术语 / 文本）与摘要
 * - 说话者语速与表达分析（Web Speech API 每句完成耗时估算）
 * - 组装发送给 /api/rewrite 的请求载荷（只发送与当前句相关的语料）
 * 浏览器界面、本机服务器与 Node 测试共用这套逻辑。
 */

export const STYLE_PRESETS = {
  neutral: {
    id: 'neutral',
    label: '标准',
    desc: '贴近原意的中性译文，不额外加入语气。',
    prompt: 'Neutral, faithful and natural. Do not add or remove information.',
  },
  business: {
    id: 'business',
    label: '商务',
    desc: '正式、简洁、面向会议与客户沟通。',
    prompt: 'Business register: professional, concise, confident and action-oriented. Prefer direct wording and standard business terminology.',
  },
  academic: {
    id: 'academic',
    label: '学术',
    desc: '严谨、完整，保留限定语、术语与逻辑连接。',
    prompt: 'Academic register: precise, formal and well-structured. Preserve hedges, qualifications and technical terminology; use explicit logical connectives.',
  },
  daily: {
    id: 'daily',
    label: '生活',
    desc: '自然口语、易懂，像日常对话一样。',
    prompt: 'Everyday conversational register: plain, friendly and natural, like spoken conversation. Avoid stiff or bureaucratic wording.',
  },
};

export const STYLE_IDS = Object.keys(STYLE_PRESETS);

export const EMPTY_CORPUS = () => ({ files: [], terms: [], pairs: [], textLines: [] });

export const DEFAULT_PERSONALIZATION = () => ({
  style: 'neutral',
  toneNote: '',
  speakerAdaptive: true,
  corpus: EMPTY_CORPUS(),
});

export const MAX_CORPUS_FILE_BYTES = 200 * 1024;
export const MAX_TERMS = 200;
export const MAX_PAIRS = 150;
export const MAX_TEXT_LINES = 200;
export const MAX_TEXT_CHARS = 20000;

/* ───────────────────────────── 语料解析 ───────────────────────────── */

function cleanCell(value) {
  return String(value ?? '')
    .replace(/\r/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .trim();
}

function looksLikeSentence(text) {
  if (!text) return false;
  if (/[.!?。？！]$/.test(text)) return true;
  // 中文长句（无标点时按长度粗略判断）
  if (/[㐀-鿿]/.test(text)) return text.length > 18;
  return text.split(/\s+/).length > 8;
}

function classifyPair(a, b, forceTerm = false) {
  if (!a || !b) return null;
  if (forceTerm) return 'term';
  if (looksLikeSentence(a) || looksLikeSentence(b)) return 'pair';
  return 'term';
}

/** 极简 CSV / TSV 行解析：支持双引号包裹字段与逗号 / Tab 分隔。 */
function splitDelimited(line, delimiter) {
  if (delimiter !== ',') return line.split(delimiter).map(cleanCell);
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cleanCell(cur));
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cleanCell(cur));
  return out;
}

function isHeaderRow(cells) {
  if (cells.length < 2) return false;
  const first = cleanCell(cells[0]).toLowerCase();
  const second = cleanCell(cells[1]).toLowerCase();
  const sourceHeads = ['source', 'src', 'en', 'english', 'term', '原文', '英文', '术语'];
  const targetHeads = ['target', 'tgt', 'zh', 'chinese', 'translation', '译文', '中文', '译法'];
  const matches = (value, heads) => heads.some((h) => value === h || value.startsWith(`${h} `) || value.startsWith(`${h}_`) || value.startsWith(`${h}(`));
  return matches(first, sourceHeads) && matches(second, targetHeads);
}

function pushTerm(result, source, target) {
  if (!source || !target) return;
  if (result.terms.length >= MAX_TERMS) {
    result.warnings.push(`术语数量超过 ${MAX_TERMS} 条，只保留前 ${MAX_TERMS} 条。`);
    return;
  }
  result.terms.push({ source, target });
}

function pushPair(result, source, target) {
  if (!source || !target) return;
  if (result.pairs.length >= MAX_PAIRS) {
    result.warnings.push(`句对数量超过 ${MAX_PAIRS} 条，只保留前 ${MAX_PAIRS} 条。`);
    return;
  }
  result.pairs.push({ source, target });
}

function pushTextLine(result, line) {
  if (!line) return;
  if (result.textLines.length >= MAX_TEXT_LINES) {
    result.warnings.push(`文本行数超过 ${MAX_TEXT_LINES} 行，只保留前 ${MAX_TEXT_LINES} 行。`);
    return;
  }
  result.textLines.push(line);
}

function parseJsonCorpus(raw, result) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    result.warnings.push('JSON 解析失败，已跳过该文件。');
    return false;
  }
  const addItem = (item) => {
    if (typeof item === 'string') {
      pushTextLine(result, cleanCell(item));
      return;
    }
    if (!item || typeof item !== 'object') return;
    const source = cleanCell(item.source ?? item.src ?? item.en ?? item.input ?? item.原文 ?? item.英文 ?? '');
    const target = cleanCell(item.target ?? item.tgt ?? item.zh ?? item.output ?? item.translation ?? item.译文 ?? item.中文 ?? '');
    const termSource = cleanCell(item.term ?? item.术语 ?? '');
    const termTarget = cleanCell(item.preferred ?? item.render ?? item.translation ?? item.zh ?? item.译法 ?? item.偏好译法 ?? '');
    if (termSource && termTarget) {
      pushTerm(result, termSource, termTarget);
      return;
    }
    if (source && target) {
      const kind = classifyPair(source, target, item.type === 'term' || item.kind === 'term');
      if (kind === 'term') pushTerm(result, source, target);
      else pushPair(result, source, target);
      return;
    }
    if (typeof item.text === 'string') pushTextLine(result, cleanCell(item.text));
  };
  if (Array.isArray(data)) {
    data.forEach(addItem);
    return true;
  }
  if (data && typeof data === 'object') {
    if (Array.isArray(data.terms)) data.terms.forEach(addItem);
    if (Array.isArray(data.pairs)) data.pairs.forEach(addItem);
    if (Array.isArray(data.sentences)) data.sentences.forEach(addItem);
    if (typeof data.text === 'string') {
      data.text.split(/\r?\n/).forEach((line) => pushTextLine(result, cleanCell(line)));
    }
    if (!data.terms && !data.pairs && !data.sentences && !data.text) addItem(data);
    return true;
  }
  return false;
}

function parseDelimitedCorpus(raw, filename, result) {
  const isTsv = /\.tsv$/i.test(filename) || raw.includes('\t');
  const delimiter = isTsv ? '\t' : ',';
  let sawHeader = false;
  raw.split(/\r?\n/).forEach((rawLine, lineIndex) => {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) return;
    let cells;
    if (line.includes('|||') && !line.includes(delimiter)) cells = line.split('|||').map(cleanCell);
    else if (line.includes('\t') && delimiter !== '\t') cells = line.split('\t').map(cleanCell);
    else cells = splitDelimited(line, delimiter);
    if (cells.length >= 2 && isHeaderRow(cells)) {
      sawHeader = true;
      return;
    }
    if (cells.length >= 2 && cells.every((c) => c === '')) return;
    if (cells.length >= 2 && cells[0] && cells[1]) {
      const kind = classifyPair(cells[0], cells[1]);
      if (kind === 'term') pushTerm(result, cells[0], cells[1]);
      else pushPair(result, cells[0], cells[1]);
    } else if (cells.length === 1 && cells[0]) {
      pushTextLine(result, cells[0]);
    } else if (cells.length === 0 || !cells.some(Boolean)) {
      return;
    } else if (lineIndex >= 0 && cells[0]) {
      pushTextLine(result, cells.join(' '));
    }
  });
  if (!sawHeader && result.terms.length + result.pairs.length === 0 && result.textLines.length === 0) {
    result.warnings.push('没有识别出可用的句对、术语或文本行。');
  }
}

function parsePlainCorpus(raw, result) {
  let chars = 0;
  raw.split(/\r?\n/).forEach((rawLine) => {
    if (chars >= MAX_TEXT_CHARS) return;
    const line = cleanCell(rawLine);
    if (!line || line.startsWith('#')) return;
    // 行内配对：原文 ||| 译文、原文 <TAB> 译文、术语 = 译法、术语 => 译法
    const pipe = line.split('|||');
    if (pipe.length >= 2 && cleanCell(pipe[0]) && cleanCell(pipe[1])) {
      const kind = classifyPair(cleanCell(pipe[0]), cleanCell(pipe[1]));
      if (kind === 'term') pushTerm(result, cleanCell(pipe[0]), cleanCell(pipe[1]));
      else pushPair(result, cleanCell(pipe[0]), cleanCell(pipe[1]));
      return;
    }
    const eqMatch = line.match(/^(.{1,80}?)\s*(?:=>|=)\s*(.{1,160})$/);
    if (eqMatch && !/[<>]=?/.test(line.slice(0, eqMatch[1].length + 2).replace(/=>/, ''))) {
      pushTerm(result, cleanCell(eqMatch[1]), cleanCell(eqMatch[2]));
      return;
    }
    const tab = line.split('\t');
    if (tab.length >= 2 && cleanCell(tab[0]) && cleanCell(tab[1])) {
      const kind = classifyPair(cleanCell(tab[0]), cleanCell(tab[1]));
      if (kind === 'term') pushTerm(result, cleanCell(tab[0]), cleanCell(tab[1]));
      else pushPair(result, cleanCell(tab[0]), cleanCell(tab[1]));
      return;
    }
    if (chars < MAX_TEXT_CHARS) {
      pushTextLine(result, line);
      chars += line.length;
    }
  });
}

/**
 * 解析单个语料文件。
 * @param {string} filename
 * @param {string} raw
 * @returns {{ok:boolean, name:string, terms:Array, pairs:Array, textLines:Array, warnings:string[]}}
 */
export function parseCorpusFile(filename, raw) {
  const name = String(filename || 'corpus.txt');
  const result = { ok: true, name, terms: [], pairs: [], textLines: [], warnings: [] };
  const text = String(raw ?? '');
  if (!text.trim()) {
    result.ok = false;
    result.warnings.push('文件内容为空。');
    return result;
  }
  if (/\.json$/i.test(name)) {
    parseJsonCorpus(text, result);
  } else if (/\.(csv|tsv)$/i.test(name)) {
    parseDelimitedCorpus(text, name, result);
  } else if (/\.(txt|md)$/i.test(name) || !/\./.test(name)) {
    parsePlainCorpus(text, result);
  } else {
    result.ok = false;
    result.warnings.push('暂不支持该文件类型（支持 .txt / .md / .csv / .tsv / .json）。');
    return result;
  }
  if (result.terms.length === 0 && result.pairs.length === 0 && result.textLines.length === 0) {
    result.ok = false;
    if (result.warnings.length === 0) result.warnings.push('没有解析出术语、句对或文本。');
  }
  return result;
}

function dedupeBy(items, keyFn) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = keyFn(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** 把新解析结果并入现有语料库（去重并限制总量）。 */
export function mergeCorpus(corpus, parsed) {
  const base = corpus ? { ...EMPTY_CORPUS(), ...corpus } : EMPTY_CORPUS();
  const next = {
    files: [...(base.files || [])],
    terms: [...(base.terms || [])],
    pairs: [...(base.pairs || [])],
    textLines: [...(base.textLines || [])],
  };
  if (parsed && parsed.ok) {
    next.terms = dedupeBy([...next.terms, ...parsed.terms], (t) => `${t.source}\u0001${t.target}`).slice(0, MAX_TERMS);
    next.pairs = dedupeBy([...next.pairs, ...parsed.pairs], (p) => `${p.source}\u0001${p.target}`).slice(0, MAX_PAIRS);
    next.textLines = [...next.textLines, ...parsed.textLines].slice(0, MAX_TEXT_LINES);
    next.files = [
      ...next.files,
      {
        name: parsed.name,
        terms: parsed.terms.length,
        pairs: parsed.pairs.length,
        textLines: parsed.textLines.length,
        warnings: parsed.warnings || [],
      },
    ].slice(-20);
  }
  return next;
}

export function corpusCounts(corpus) {
  const c = corpus || EMPTY_CORPUS();
  return {
    files: (c.files || []).length,
    terms: (c.terms || []).length,
    pairs: (c.pairs || []).length,
    textLines: (c.textLines || []).length,
  };
}

export function corpusHasContent(corpus) {
  const n = corpusCounts(corpus);
  return n.terms + n.pairs + n.textLines > 0;
}

/* ───────────────────────────── 说话者画像 ───────────────────────────── */

const RATE_THRESHOLDS = {
  en: { slow: 115, fast: 165 },
  'zh-CN': { slow: 170, fast: 260 },
};

export const RATE_LABELS = {
  fast: '语速偏快',
  medium: '语速适中',
  slow: '语速偏慢',
  unknown: '语速待观察',
};

export const EXPRESSION_LABELS = {
  formal: '表达正式',
  neutral: '表达中性',
  colloquial: '表达口语化',
  unknown: '表达待观察',
};

/** 统计词数（英文）或字数（中文：汉字 + 英文词 / 数字串）。 */
export function countUnits(text, lang = 'en') {
  const str = String(text ?? '');
  if (lang === 'zh-CN') {
    const cjk = (str.match(/[㐀-鿿]/g) || []).length;
    const latin = (str.match(/[A-Za-z0-9]+(?:['’][A-Za-z]+)?/g) || []).length;
    return cjk + latin;
  }
  return (str.match(/[A-Za-z0-9]+(?:['’][A-Za-z]+)?/g) || []).length;
}

const FORMAL_EN = /\b(therefore|however|furthermore|moreover|regarding|pursuant|hereby|accordingly|consequently|nevertheless|substantial|implement|initiative|framework|stakeholder|facilitate|prioritize|ensure|provide|require[sd]?|policy|objective|assessment|significant|respectively|comprehensive)\b/gi;
const FORMAL_ZH = /(因此|此外|鉴于|旨在|综上所述|进一步|落实|推进|举措|框架|政策|评估|确保|显著|机制|基于|关于|以及|从而|进而)/g;
const COLLOQUIAL_EN = /\b(gonna|wanna|kinda|sorta|yeah|yep|stuff|things|awesome|cool|okay|ok|basically|actually|honestly|pretty much|a lot of|you know|i mean)\b/gi;
const COLLOQUIAL_ZH = /(其实|挺|特别|超级|反正|差不多|啥|咋|挺不错|搞定|一下子|好多)/g;
const FILLER_EN = /\b(um+|uh+|er+|erm+|like|hmm+)\b/gi;
const FILLER_ZH = /(嗯|呃|那个|就是说|然后呢|吧|呢|啊|嘛)/g;
const CONTRACTION_EN = /\b\w+['’](?:t|re|ve|ll|d|m)\b/gi;

function countMatches(text, re) {
  re.lastIndex = 0;
  let n = 0;
  while (re.exec(text) !== null) n += 1;
  return n;
}

function expressionFromCounts({ formal, colloquial, fillers, contractions, units, english }) {
  if (units < 8) return 'unknown';
  const colloquialTotal = colloquial + contractions;
  const score = formal * 1.2 - colloquialTotal - fillers * 1.5;
  if (score >= 0.8) return 'formal';
  if (score <= -0.8) return 'colloquial';
  if (english && formal === 0 && colloquialTotal + fillers >= 1) return 'colloquial';
  return 'neutral';
}

/**
 * 根据每句识别结果与耗时分析说话者。
 * @param {Array<{text:string, durationMs:number}>} samples
 * @param {'en'|'zh-CN'} lang
 */
export function analyzeSpeaker(samples = [], lang = 'en') {
  const list = (Array.isArray(samples) ? samples : []).filter((s) => s && typeof s.text === 'string' && s.text.trim());
  const normalizedLang = lang === 'zh-CN' ? 'zh-CN' : 'en';
  if (list.length === 0) {
    return {
      language: normalizedLang,
      samples: 0,
      units: 0,
      durationMs: 0,
      ratePerMin: null,
      rateLabel: 'unknown',
      expression: 'unknown',
      avgSentenceLength: 0,
      fillers: 0,
      formalCues: 0,
      colloquialCues: 0,
      longSentence: false,
    };
  }
  let units = 0;
  let durationMs = 0;
  let formal = 0;
  let colloquial = 0;
  let fillers = 0;
  let contractions = 0;
  for (const sample of list) {
    const text = sample.text.trim();
    units += countUnits(text, normalizedLang);
    const d = Number(sample.durationMs);
    durationMs += Number.isFinite(d) && d > 0 ? Math.min(30000, Math.max(500, d)) : 1000;
    if (normalizedLang === 'zh-CN') {
      formal += countMatches(text, FORMAL_ZH);
      colloquial += countMatches(text, COLLOQUIAL_ZH);
      fillers += countMatches(text, FILLER_ZH);
    } else {
      formal += countMatches(text, FORMAL_EN);
      colloquial += countMatches(text, COLLOQUIAL_EN);
      fillers += countMatches(text, FILLER_EN);
      contractions += countMatches(text, CONTRACTION_EN);
    }
  }
  const maxPlausibleRate = normalizedLang === 'zh-CN' ? 600 : 400;
  const rawRate = durationMs > 0 ? Math.round(units / (durationMs / 60000)) : null;
  const rate = rawRate == null ? null : Math.min(maxPlausibleRate, rawRate);
  const thresholds = RATE_THRESHOLDS[normalizedLang];
  let rateLabel = 'unknown';
  if (rate != null && Number.isFinite(rate)) {
    if (rate >= thresholds.fast) rateLabel = 'fast';
    else if (rate < thresholds.slow) rateLabel = 'slow';
    else rateLabel = 'medium';
  }
  const expression = expressionFromCounts({
    formal,
    colloquial,
    fillers,
    contractions,
    units,
    english: normalizedLang === 'en',
  });
  const avgSentenceLength = Math.round(units / list.length);
  const longThreshold = normalizedLang === 'zh-CN' ? 24 : 18;
  return {
    language: normalizedLang,
    samples: list.length,
    units,
    durationMs,
    ratePerMin: rate,
    rateLabel,
    expression,
    avgSentenceLength,
    fillers,
    formalCues: formal,
    colloquialCues: colloquial,
    longSentence: avgSentenceLength >= longThreshold,
  };
}

/** 返回给界面显示的中文说明（英文界面由 i18n 规则 / 词典翻译）。 */
export function adaptationHints(profile) {
  if (!profile || !profile.samples) return [];
  const hints = [];
  if (profile.rateLabel === 'fast') hints.push('语速偏快 → 译文更简洁，优先使用缩写与短句');
  else if (profile.rateLabel === 'slow') hints.push('语速偏慢 → 译文更完整，保留修饰与细节');
  if (profile.expression === 'formal') hints.push('表达正式 → 使用正式书面语');
  else if (profile.expression === 'colloquial') hints.push('表达口语化 → 在所选风格内保留自然口语语气');
  if (profile.longSentence) hints.push('句子偏长 → 适当分句，保证可读性');
  return hints;
}

/* ───────────────────────────── 改写请求载荷 ───────────────────────────── */

function normalizeForSearch(value) {
  return String(value ?? '').toLowerCase();
}

/** 只挑选与当前句子 / 基准译文相关的术语与句对，控制发送给模型的上下文长度。 */
export function selectRelevantCorpus(corpus, text, baseTranslation, limit = { terms: 12, pairs: 4 }) {
  const c = corpus || EMPTY_CORPUS();
  const haystack = `${normalizeForSearch(text)} ${normalizeForSearch(baseTranslation)}`;
  const relevantTerms = [];
  for (const term of c.terms || []) {
    const a = normalizeForSearch(term.source).trim();
    const b = normalizeForSearch(term.target).trim();
    if ((a && haystack.includes(a)) || (b && haystack.includes(b))) relevantTerms.push(term);
    if (relevantTerms.length >= limit.terms) break;
  }
  const scoredPairs = (c.pairs || [])
    .map((pair) => {
      const tokens = normalizeForSearch(pair.source)
        .split(/[^a-z0-9㐀-鿿]+/g)
        .filter((t) => t.length >= 2);
      const score = tokens.reduce((n, t) => n + (haystack.includes(t) ? 1 : 0), 0);
      return { pair, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit.pairs)
    .map((x) => x.pair);
  return {
    terms: relevantTerms,
    pairs: scoredPairs,
    style_text_sample: (c.textLines || []).join(' ').slice(0, 500),
  };
}

/**
 * 组装 /api/rewrite 载荷。
 * @returns {object} payload，其中 payload.shouldRewrite 表示是否需要调用模型改写
 */
export function buildPersonalizationPayload({
  personal,
  corpus,
  text,
  baseTranslation,
  sourceLang,
  targetLang,
  speaker = null,
}) {
  const p = { ...DEFAULT_PERSONALIZATION(), ...(personal || {}) };
  const c = corpus || p.corpus || EMPTY_CORPUS();
  const hasCorpus = corpusHasContent(c);
  const hasSpeaker = Boolean(p.speakerAdaptive && speaker && speaker.samples > 0);
  const hasNote = Boolean(String(p.toneNote || '').trim());
  const shouldRewrite = p.style !== 'neutral' || hasNote || hasCorpus || hasSpeaker;
  const selected = selectRelevantCorpus(c, text, baseTranslation);
  const payload = {
    version: 1,
    source_lang: sourceLang,
    target_lang: targetLang,
    text: String(text ?? '').trim(),
    base_translation: String(baseTranslation ?? '').trim(),
    style: STYLE_PRESETS[p.style] ? p.style : 'neutral',
    custom_instruction: String(p.toneNote || '').trim().slice(0, 240),
    corpus: {
      terms: selected.terms,
      pairs: selected.pairs,
      style_text_sample: selected.style_text_sample,
      counts: corpusCounts(c),
    },
    speaker: hasSpeaker
      ? {
          language: speaker.language,
          samples: speaker.samples,
          rate_per_min: speaker.ratePerMin,
          rate_label: speaker.rateLabel,
          expression: speaker.expression,
          avg_sentence_length: speaker.avgSentenceLength,
          fillers: speaker.fillers,
          long_sentence: Boolean(speaker.longSentence),
        }
      : null,
    shouldRewrite,
  };
  return payload;
}

/** 当前个性化设置是否处于「非默认」状态（用于工具栏高亮与未配置提示）。 */
export function isPersonalizationActive(personal, corpus) {
  const p = { ...DEFAULT_PERSONALIZATION(), ...(personal || {}) };
  return p.style !== 'neutral' || Boolean(String(p.toneNote || '').trim()) || corpusHasContent(corpus || p.corpus);
}
