/**
 * 界面双语层：English / 繁體中文（默认 English，可在页面顶部切换并记住选择）。
 * 做法：源码模板保持简体中文作为「源文案」；本模块在 DOM 渲染时把界面文字与属性
 * （title / aria-label / placeholder）替换为当前语言的译文。术语译名、定义、例句与
 * 语料参考译文等内容数据通过 SKIP_SELECTOR 排除，不做翻译。
 * 繁體中文由 OpenCC 简繁词典离线生成的字符 / 词组映射（src/i18n/s2t.js）转换。
 */
import { EN } from './i18n/en.js';
import { EN_RULES } from './i18n/rules.js';
import { S2T_CHARS, S2T_PHRASES } from './i18n/s2t.js';

const STORAGE_KEY = 'termpilot.locale';
const LOCALES = ['en', 'zh-Hant', 'zh-Hans'];
export const DEFAULT_LOCALE = 'en';
const CJK_RE = /[㐀-鿿]/;

/** 内容数据（术语译名 / 定义 / 例句 / 参考译文等）保持原样，不参与界面翻译。 */
const SKIP_SELECTOR = [
  '[data-no-i18n]',
  '[translate="no"]',
  '.s-zh-text',
  '.p-zh',
  '.spot-zh-main',
  '.spot-zh-yue',
  '.spot-yue-note',
  '.spot-def',
  '.ex-zh',
  '.summary-term',
  '.ri-zh',
  '.history-zh',
  '.ahead-zh',
  '.g-mandarin',
  '.g-cantonese',
  '.td-trans-text',
  '.td-yue-note',
  '.td-block > p',
  '.td-example .ex-zh',
  '.td-en',
  '.mic-final-text',
  '.mic-interim',
  '.mic-zh-text',
].join(',');

const SKIP_TAGS = 'script,style,noscript,code,pre';

let locale = DEFAULT_LOCALE;
let observer = null;
const listeners = new Set();

const textSources = new WeakMap();
const textLast = new WeakMap();
const trackedText = new Set();
const attrSources = new WeakMap(); // el -> Map(attr -> source)
const attrLast = new WeakMap(); // el -> Map(attr -> translated)
const trackedAttrEls = new Set();
const mixedData = new WeakMap(); // el -> { nodes, els, rawTemplate }
const mixedParents = new Set();
const mixedApplied = new WeakMap(); // el -> locale

/* ───────────────────────────── 繁简转换 ───────────────────────────── */

let phraseMax = 0;
for (const key in S2T_PHRASES) phraseMax = Math.max(phraseMax, key.length);

export function toHant(text) {
  const str = String(text ?? '');
  if (!CJK_RE.test(str)) return str;
  let out = '';
  let i = 0;
  while (i < str.length) {
    let hitLen = 0;
    let hitVal = '';
    const maxLen = Math.min(phraseMax, str.length - i);
    for (let len = maxLen; len >= 2; len -= 1) {
      const sub = str.slice(i, i + len);
      if (Object.hasOwn(S2T_PHRASES, sub)) {
        hitLen = len;
        hitVal = S2T_PHRASES[sub];
        break;
      }
    }
    if (hitLen) {
      out += hitVal;
      i += hitLen;
      continue;
    }
    const ch = str[i];
    out += Object.hasOwn(S2T_CHARS, ch) ? S2T_CHARS[ch] : ch;
    i += 1;
  }
  return out;
}

/* ───────────────────────────── 文本键与查表 ───────────────────────────── */

function normSpaces(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

function splitDigits(text) {
  const nums = [];
  let out = '';
  let last = 0;
  const re = /\d+(?:[.,]\d+)*/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    out += text.slice(last, m.index);
    out += `⟦N${nums.length}⟧`;
    nums.push(m[0]);
    last = m.index + m[0].length;
  }
  out += text.slice(last);
  return { key: out, nums };
}

function fillNumbers(template, nums) {
  if (!nums || nums.length === 0) return template;
  return template.replace(/⟦N(\d+)⟧/g, (m, idx) => (nums[Number(idx)] !== undefined ? nums[Number(idx)] : m));
}

/** 把简单文本转成查表键：折叠空白，所有数字替换为 ⟦N0⟧ 等占位符以复用译文。 */
function keyInfoFor(text) {
  const key = normSpaces(text);
  const { key: numKey, nums } = splitDigits(key);
  return { key: numKey, nums, hasDigits: nums.length > 0 };
}

function lookupEnKey(key, nums) {
  if (Object.hasOwn(EN, key)) return fillNumbers(EN[key], nums);
  for (const [re, repl] of EN_RULES) {
    if (re.test(key)) {
      const out = key.replace(re, repl);
      return fillNumbers(out, nums);
    }
  }
  return null;
}

/** 审计 / 生成词典时判断一个键是否已由规则覆盖。 */
export function isCoveredByRule(key) {
  return EN_RULES.some(([re]) => re.test(key));
}

export function translate(source) {
  if (source == null) return source;
  const str = String(source);
  if (locale === 'zh-Hans' || !CJK_RE.test(str)) return str;
  if (locale === 'zh-Hant') return toHant(str);
  const { key, nums } = keyInfoFor(str);
  const hit = lookupEnKey(key, nums);
  return hit != null ? hit : str;
}

/** 供程序内动态文本使用（标题、toast 等也可通过 DOM 观察自动翻译）。 */
export function tr(text) {
  return translate(text);
}

export function getLocale() {
  return locale;
}

export function onLocaleChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* ───────────────────────────── 文本节点 / 属性 / 混合块 ───────────────────────────── */

function isSkipped(el) {
  if (!el || el.nodeType !== 1) return false;
  return Boolean(el.closest(SKIP_SELECTOR) || el.closest(SKIP_TAGS));
}

function setTextNode(node, value) {
  if (node.nodeValue === value) return;
  applying = true;
  node.nodeValue = value;
  applying = false;
}

function localizeTextNode(node) {
  if (!node || node.nodeType !== 3 || !node.isConnected) return;
  const parent = node.parentElement;
  if (!parent || isSkipped(parent)) return;
  let source = textSources.has(node) ? textSources.get(node) : node.nodeValue;
  if (textSources.has(node) && node.nodeValue !== textLast.get(node)) {
    // 代码重新设置了该文本节点，视为新的源文案
    source = node.nodeValue;
  }
  if (!CJK_RE.test(source)) return;
  const parts = source.match(/^(\s*)([\s\S]*?)(\s*)$/);
  const lead = parts ? parts[1] : '';
  const middle = parts ? parts[2] : source;
  const trail = parts ? parts[3] : '';
  let result;
  if (locale === 'zh-Hant') {
    result = toHant(middle);
  } else if (locale === 'zh-Hans') {
    result = middle;
  } else {
    const { key, nums } = keyInfoFor(middle);
    const hit = lookupEnKey(key, nums);
    result = hit != null ? hit : middle;
  }
  const next = lead + result + trail;
  textSources.set(node, source);
  textLast.set(node, next);
  trackedText.add(node);
  setTextNode(node, next);
}

function localizeAttr(el, attr) {
  if (!el || el.nodeType !== 1 || !el.isConnected) return;
  if (isSkipped(el)) return;
  const cur = el.getAttribute(attr);
  if (cur == null) return;
  let srcMap = attrSources.get(el);
  let lastMap = attrLast.get(el);
  let source = srcMap && srcMap.has(attr) ? srcMap.get(attr) : cur;
  if (lastMap && lastMap.has(attr) && cur !== lastMap.get(attr)) source = cur;
  if (!CJK_RE.test(source)) return;
  let result;
  if (locale === 'zh-Hant') {
    result = toHant(source);
  } else if (locale === 'zh-Hans') {
    result = source;
  } else {
    const { key, nums } = keyInfoFor(source);
    const hit = lookupEnKey(key, nums);
    result = hit != null ? hit : source;
  }
  if (!srcMap) {
    srcMap = new Map();
    attrSources.set(el, srcMap);
  }
  if (!lastMap) {
    lastMap = new Map();
    attrLast.set(el, lastMap);
  }
  srcMap.set(attr, source);
  lastMap.set(attr, result);
  trackedAttrEls.add(el);
  if (cur !== result) {
    applying = true;
    el.setAttribute(attr, result);
    applying = false;
  }
}

function isMixedElement(el) {
  if (isSkipped(el)) return false;
  let hasElementChild = false;
  let hasCjkText = false;
  for (const child of el.childNodes) {
    if (child.nodeType === 1) hasElementChild = true;
    else if (child.nodeType === 3 && CJK_RE.test(child.nodeValue)) hasCjkText = true;
  }
  return hasElementChild && hasCjkText;
}

/** 为混合内容元素生成带 ⟦E0⟧（子元素）与 ⟦N0⟧（数字）占位符的查表键。 */
function buildMixedKey(el) {
  const els = [];
  let raw = '';
  for (const child of el.childNodes) {
    if (child.nodeType === 3) raw += child.nodeValue;
    else if (child.nodeType === 1) {
      raw += `⟦E${els.length}⟧`;
      els.push(child);
    }
  }
  raw = normSpaces(raw);
  const segments = raw.split(/(⟦E\d+⟧)/g);
  const nums = [];
  let key = '';
  for (const seg of segments) {
    if (/^⟦E\d+⟧$/.test(seg)) {
      key += seg;
    } else {
      const split = splitDigits(seg);
      key += split.key.replace(/⟦N(\d+)⟧/g, (m, idx) => {
        nums.push(split.nums[Number(idx)]);
        return `⟦N${nums.length - 1}⟧`;
      });
    }
  }
  return { key, nums, els, raw };
}

function localizeMixed(el) {
  if (mixedApplied.get(el) === locale && mixedData.has(el)) {
    let hasDirectCjk = false;
    for (const child of el.childNodes) {
      if (child.nodeType === 3 && CJK_RE.test(child.nodeValue)) {
        hasDirectCjk = true;
        break;
      }
    }
    if (!hasDirectCjk) return true;
    // 元素内容被重新渲染成新的中文源文案：丢弃旧的原始节点记录后重新翻译
    mixedData.delete(el);
    mixedParents.delete(el);
    mixedApplied.delete(el);
  }
  const built = buildMixedKey(el);
  if (!CJK_RE.test(built.raw)) return false;
  if (locale === 'zh-Hant' || locale === 'zh-Hans') return false; // 繁简/原文无需重排
  const { key, nums, els, raw } = built;
  let translated = Object.hasOwn(EN, key) ? fillNumbers(EN[key], nums) : null;
  if (translated == null) return false;
  // 校验：所有子元素占位符必须恰好出现一次，且不能出现越界或未知占位符
  for (let i = 0; i < els.length; i += 1) {
    const token = `⟦E${i}⟧`;
    const count = translated.split(token).length - 1;
    if (count !== 1) return false;
  }
  let em;
  const eRe = /⟦E(\d+)⟧/g;
  let seenE = 0;
  while ((em = eRe.exec(translated)) !== null) {
    seenE += 1;
    if (Number(em[1]) >= els.length) return false;
  }
  if (seenE !== els.length) return false;
  if (translated.replace(/⟦E\d+⟧/g, '').includes('⟦E')) return false;
  const originals = [...el.childNodes];
  mixedData.set(el, { nodes: originals, els, raw });
  mixedParents.add(el);
  const pieces = translated.split(/(⟦E\d+⟧)/g);
  const frag = document.createDocumentFragment();
  for (const piece of pieces) {
    const m = piece.match(/^⟦E(\d+)⟧$/);
    if (m) {
      const idx = Number(m[1]);
      if (idx < els.length) frag.append(els[idx]);
    } else if (piece) {
      frag.append(document.createTextNode(piece));
    }
  }
  applying = true;
  el.replaceChildren(frag);
  applying = false;
  mixedApplied.set(el, locale);
  // 递归处理占位子元素内部的文字与属性
  for (const child of els) {
    if (child.isConnected) localizeTree(child);
  }
  return true;
}

function localizeTree(node) {
  if (!node) return;
  if (node.nodeType === 3) {
    localizeTextNode(node);
    return;
  }
  if (node.nodeType !== 1) return;
  if (isSkipped(node)) return;
  localizeAttr(node, 'title');
  localizeAttr(node, 'aria-label');
  localizeAttr(node, 'placeholder');
  if (isMixedElement(node) && localizeMixed(node)) return;
  for (const child of [...node.childNodes]) localizeTree(child);
}

function restoreAll() {
  for (const el of [...mixedParents]) {
    const data = mixedData.get(el);
    if (data && el.isConnected) {
      applying = true;
      el.replaceChildren(...data.nodes);
      applying = false;
    }
    mixedData.delete(el);
    mixedParents.delete(el);
    mixedApplied.delete(el);
  }
  for (const node of trackedText) {
    if (!node.isConnected) {
      trackedText.delete(node);
      continue;
    }
    const source = textSources.get(node);
    if (source != null) setTextNode(node, source);
  }
  for (const el of trackedAttrEls) {
    if (!el.isConnected) {
      trackedAttrEls.delete(el);
      continue;
    }
    const map = attrSources.get(el);
    if (!map) continue;
    applying = true;
    for (const [attr, source] of map.entries()) el.setAttribute(attr, source);
    applying = false;
    attrLast.delete(el);
  }
}

/* ───────────────────────────── 语言切换与初始化 ───────────────────────────── */

let applying = false;

function updateButtons() {
  const current = locale === 'zh-Hans' ? 'zh-Hant' : locale;
  for (const btn of document.querySelectorAll('[data-locale-btn]')) {
    const active = btn.dataset.localeBtn === current;
    btn.setAttribute('aria-pressed', String(active));
    btn.classList.toggle('is-active', active);
  }
}

export function setLocale(next, { persist = true } = {}) {
  if (!LOCALES.includes(next)) return;
  if (next === locale) {
    updateButtons();
    return;
  }
  restoreAll();
  locale = next;
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* 隐私模式等场景忽略 */
    }
  }
  document.documentElement.lang = next === 'en' ? 'en' : 'zh-Hant';
  updateButtons();
  localizeTree(document.documentElement);
  for (const fn of listeners) {
    try {
      fn(locale);
    } catch {
      /* 监听者异常不影响界面 */
    }
  }
}

function handleMutations(mutations) {
  if (applying) return;
  const addedByTarget = new Map();
  const others = [];
  for (const m of mutations) {
    if (m.type === 'childList') {
      if (m.target && m.target.nodeType === 1) {
        if (!addedByTarget.has(m.target)) addedByTarget.set(m.target, []);
        for (const n of m.addedNodes) if (n.nodeType === 1 || n.nodeType === 3) addedByTarget.get(m.target).push(n);
      } else {
        for (const n of m.addedNodes) if (n.nodeType === 1 || n.nodeType === 3) others.push(n);
      }
    } else if (m.type === 'characterData') {
      localizeTextNode(m.target);
    } else if (m.type === 'attributes') {
      localizeAttr(m.target, m.attributeName);
    }
  }
  for (const [target, nodes] of addedByTarget.entries()) {
    if (!target.isConnected) continue;
    if (locale === 'en' && isMixedElement(target) && localizeMixed(target)) continue;
    for (const n of nodes) {
      if (n.nodeType === 3) localizeTextNode(n);
      else if (n.isConnected) localizeTree(n);
    }
  }
  for (const n of others) {
    if (n.nodeType === 3) localizeTextNode(n);
    else if (n.isConnected) localizeTree(n);
  }
}

export function initI18n() {
  let saved = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    saved = null;
  }
  locale = LOCALES.includes(saved) ? saved : DEFAULT_LOCALE;
  document.documentElement.lang = locale === 'en' ? 'en' : 'zh-Hant';
  document.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-locale-btn]');
    if (!btn) return;
    setLocale(btn.dataset.localeBtn);
  });
  updateButtons();
  localizeTree(document.documentElement);
  if (!observer) {
    observer = new MutationObserver(handleMutations);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['title', 'aria-label', 'placeholder'],
    });
  }
  return locale;
}

/** 供测试 / 审计脚本使用：收集当前 DOM 中尚未翻译的界面字符串键。 */
export function collectUntranslated(root = document.body) {
  const out = new Set();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    if (node.nodeType === 3) {
      const p = node.parentElement;
      if (p && !isSkipped(p)) {
        const t = normSpaces(node.nodeValue);
        if (t && CJK_RE.test(t)) {
          const { key } = keyInfoFor(t);
          if (lookupEnKey(key, []) == null) out.add('T:' + key);
        }
      }
    } else if (node.nodeType === 1 && !isSkipped(node)) {
      for (const attr of ['title', 'aria-label', 'placeholder']) {
        const v = node.getAttribute(attr);
        if (v && CJK_RE.test(v)) {
          const { key } = keyInfoFor(v);
          if (lookupEnKey(key, []) == null) out.add(`@${attr}:${key}`);
        }
      }
    }
    node = walker.nextNode();
  }
  return [...out];
}

/** 供测试 / 审计脚本使用：在繁體模式下收集仍未转换的简体界面文字。 */
export function collectHantLeftovers(root = document.body) {
  const out = new Set();
  const check = (text) => {
    if (CJK_RE.test(text) && toHant(text) !== text) out.add(normSpaces(text));
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    if (node.nodeType === 3) {
      const p = node.parentElement;
      if (p && !isSkipped(p)) check(node.nodeValue);
    } else if (node.nodeType === 1 && !isSkipped(node)) {
      for (const attr of ['title', 'aria-label', 'placeholder']) {
        const v = node.getAttribute(attr);
        if (v) check(v);
      }
    }
    node = walker.nextNode();
  }
  return [...out];
}

/** 供测试 / 审计脚本使用：收集当前已渲染 DOM 中的待翻译键（extract 用，不翻译）。 */
export function extractKeys(root = document.body) {
  const out = new Map();
  const add = (kind, key, raw) => {
    if (CJK_RE.test(raw || key) && !out.has(key)) out.set(key, { kind, raw });
  };
  const walk = (node) => {
    if (!node) return;
    if (node.nodeType === 3) {
      const p = node.parentElement;
      if (!p || isSkipped(p)) return;
      const t = normSpaces(node.nodeValue);
      if (!t || !CJK_RE.test(t)) return;
      const { key } = keyInfoFor(t);
      add(/\d/.test(t) ? 'num' : 'text', key, t);
      return;
    }
    if (node.nodeType !== 1) return;
    if (isSkipped(node)) return;
    for (const attr of ['title', 'aria-label', 'placeholder']) {
      const v = node.getAttribute(attr);
      if (v && CJK_RE.test(v)) {
        const t = normSpaces(v);
        const { key } = keyInfoFor(t);
        add('attr', key, t);
      }
    }
    if (isMixedElement(node)) {
      const { key, els, raw } = buildMixedKey(node);
      if (CJK_RE.test(raw)) {
        if (Object.keys(EN).length > 0) {
          // 记录供生成词典；即使已有词条也收集（便于后续更新）
        }
        out.set(key, { kind: 'mixed', raw });
      }
      for (const child of els) walk(child);
      return;
    }
    for (const child of [...node.childNodes]) walk(child);
  };
  walk(root);
  return [...out.entries()].map(([key, v]) => ({ key, ...v }));
}
