/**
 * 滚动上下文消歧（纯函数，无 DOM 依赖）。
 * 用「前 2 句 / 后 1 句」的滚动窗口为每个术语命中提供「上下文依据」：
 * - full-form：本句直接出现英文全称或完整变体
 * - coref-same / coref-prev / coref-next：缩写或简称 → 窗口内出现的完整形式
 * - keyword-context / ambiguous：多义短别名（code / bot / TA / prompt）用语境关键词校验，无证据时标记待复核
 * - domain-context：窗口内同领域术语的语境确认
 * - literal：窗口内没有更多证据时的字面匹配
 *
 * 上下文层只解释命中，不增删命中：hit 数量仍由 matcher + timeline 决定。
 */
import { normalizeForMatch, aliasesForTerm } from './matcher.js';

export const CONTEXT_WINDOW = { prev: 2, next: 1 };
export const CONTEXT_KINDS = [
  'full-form',
  'coref-same',
  'coref-prev',
  'coref-next',
  'keyword-context',
  'domain-context',
  'ambiguous',
  'literal',
];

/** 常见多义短别名的语境关键词（归一化后按词边界匹配）。 */
const SENSE_GUARDS = {
  code: ['program', 'programming', 'computer', 'software', 'coding', 'python', 'javascript', 'developer'],
  bot: ['chat', 'chatbot', 'assistant', 'conversation', 'ai'],
  ta: ['teaching', 'teacher', 'classroom', 'course', 'student', 'lecture'],
  prompt: ['ai', 'model', 'chatgpt', 'llm', 'language model', 'chatbot'],
};

function norm(value) {
  return normalizeForMatch(value ?? '').trim().replace(/\s+/g, ' ');
}

function isWordChar(ch) {
  return ch !== undefined && /[a-z0-9]/.test(ch);
}

/** 归一化文本里按词边界查找短语（避免 ai 命中 said 之类），返回下标或 -1。 */
function findPhraseIndex(haystackNorm, needleNorm) {
  if (!needleNorm) return -1;
  let from = 0;
  while (from <= haystackNorm.length) {
    const idx = haystackNorm.indexOf(needleNorm, from);
    if (idx < 0) return -1;
    const before = haystackNorm[idx - 1];
    const after = haystackNorm[idx + needleNorm.length];
    if (!isWordChar(before) && !isWordChar(after)) return idx;
    from = idx + 1;
  }
  return -1;
}

export function containsPhrase(haystackNorm, needleNorm) {
  return findPhraseIndex(haystackNorm, needleNorm) >= 0;
}

/** 缩写或明显更短的别名（如 AI、R&D、AI+、2 sigma、1-to-1、AIRDI）。 */
export function isShortAlias(aliasNorm, term) {
  const enNorm = norm(term.en);
  if (aliasNorm === enNorm) return false;
  const abbrNorm = term.abbr ? norm(term.abbr) : '';
  if (abbrNorm && aliasNorm === abbrNorm) return true;
  return aliasNorm.length < enNorm.length * 0.6;
}

function longFormsFor(term) {
  const seen = new Set();
  const out = [];
  for (const alias of aliasesForTerm(term)) {
    if (isShortAlias(alias.norm, term)) continue;
    if (seen.has(alias.norm)) continue;
    seen.add(alias.norm);
    out.push(alias);
  }
  out.sort((a, b) => b.norm.length - a.norm.length);
  return out;
}

function findLongFormInText(text, term, excludeNorm = '') {
  const hay = norm(text);
  for (const cand of longFormsFor(term)) {
    if (cand.norm === excludeNorm) continue;
    const idx = findPhraseIndex(hay, cand.norm);
    if (idx >= 0) {
      // normalizeForMatch 只做等长替换，可直接按下标回切原文保留真实大小写
      const slice = text.slice(idx, idx + cand.norm.length);
      return norm(slice) === cand.norm ? slice : cand.raw;
    }
  }
  return null;
}

function windowWhere(item, selfLabel = '本句') {
  if (item.relation === 'same') return selfLabel;
  if (item.relation === 'next') return `下一句（${item.sentence.id}）`;
  return item.distance === 1 ? `前 1 句（${item.sentence.id}）` : `前 ${item.distance} 句（${item.sentence.id}）`;
}

function windowOrder(sentences, index) {
  const out = [{ sentence: sentences[index], index, relation: 'same', distance: 0 }];
  for (let d = 1; d <= CONTEXT_WINDOW.prev; d += 1) {
    if (sentences[index - d]) out.push({ sentence: sentences[index - d], index: index - d, relation: 'prev', distance: d });
  }
  for (let d = 1; d <= CONTEXT_WINDOW.next; d += 1) {
    if (sentences[index + d]) out.push({ sentence: sentences[index + d], index: index + d, relation: 'next', distance: d });
  }
  return out;
}

function locateLongForm(sentences, index, term, excludeNorm = '') {
  const same = findLongFormInText(sentences[index].en, term, excludeNorm);
  if (same) return { relation: 'same', sentence: sentences[index], surface: same };
  for (let d = 1; d <= CONTEXT_WINDOW.prev; d += 1) {
    const s = sentences[index - d];
    if (!s) break;
    const found = findLongFormInText(s.en, term, excludeNorm);
    if (found) return { relation: 'prev', distance: d, sentence: s, surface: found };
  }
  for (let d = 1; d <= CONTEXT_WINDOW.next; d += 1) {
    const s = sentences[index + d];
    if (!s) break;
    const found = findLongFormInText(s.en, term, excludeNorm);
    if (found) return { relation: 'next', distance: d, sentence: s, surface: found };
  }
  return null;
}

function selfEvidence(sentence, surface) {
  return [{ sentenceId: sentence.id, relation: 'self', surface }];
}

/**
 * 为一条命中生成上下文依据。
 * @param {Array} sentences timeline.sentences（含 id / en / hits）
 * @param {number} index 当前句下标
 * @param {{termId:string,text:string}} hit
 * @param {object} term 术语库词条（en / abbr / variants / domain）
 * @param {Map<string,object>} termsById 术语表 id → term
 */
export function resolveHitContext(sentences, index, hit, term, termsById = new Map()) {
  const sentence = sentences[index];
  const aliasNorm = norm(hit.text);
  const enNorm = norm(term.en);
  const evidence = selfEvidence(sentence, hit.text);

  // 1) 本句完整英文术语
  if (aliasNorm === enNorm && !isShortAlias(aliasNorm, term)) {
    return {
      kind: 'full-form',
      label: '完整形式',
      confidence: 'high',
      detail: `本句出现完整英文术语「${term.en}」${term.abbr ? `（缩写 ${term.abbr}）` : ''}`,
      evidence,
    };
  }

  // 2) 本句完整变体（如 National AI+ Initiative、2 sigma problem）；多义短别名先交给语境校验
  if (!isShortAlias(aliasNorm, term) && !SENSE_GUARDS[aliasNorm]) {
    return {
      kind: 'full-form',
      label: '完整形式',
      confidence: 'high',
      detail: aliasNorm === enNorm
        ? `本句出现完整英文术语「${term.en}」`
        : `本句出现完整形式「${hit.text}」（标准形式：${term.en}）`,
      evidence,
    };
  }

  // 3) 缩写 / 简称 → 在滚动窗口里找同一术语的完整形式
  const found = locateLongForm(sentences, index, term, aliasNorm);
  if (found) {
    if (found.relation === 'same') {
      return {
        kind: 'coref-same',
        label: '本句呼应',
        confidence: 'high',
        detail: `本句后文出现完整形式「${found.surface}」，「${hit.text}」沿用同一术语`,
        evidence: [...evidence, { sentenceId: sentence.id, relation: 'same-later', surface: found.surface }],
      };
    }
    if (found.relation === 'prev') {
      const d = found.distance;
      return {
        kind: 'coref-prev',
        label: '前文呼应',
        confidence: 'high',
        detail: `前 ${d} 句（${found.sentence.id}）出现完整形式「${found.surface}」，本句「${hit.text}」沿用同一术语`,
        evidence: [...evidence, { sentenceId: found.sentence.id, relation: `prev${d}`, surface: found.surface }],
      };
    }
    return {
      kind: 'coref-next',
      label: '后文呼应',
      confidence: 'high',
      detail: `下一句（${found.sentence.id}）出现完整形式「${found.surface}」，与本句「${hit.text}」指向同一术语`,
      evidence: [...evidence, { sentenceId: found.sentence.id, relation: 'next1', surface: found.surface }],
    };
  }

  const win = windowOrder(sentences, index);

  // 4) 多义短别名：先用语境关键词校验，找不到就标记待复核
  const guard = SENSE_GUARDS[aliasNorm];
  if (guard) {
    for (const item of win) {
      const hay = norm(item.sentence.en);
      for (const kw of guard) {
        if (containsPhrase(hay, norm(kw))) {
          return {
            kind: 'keyword-context',
            label: '上下文词义',
            confidence: 'medium',
            detail: `${windowWhere(item)}出现关键词「${kw}」，判断此处「${hit.text}」指 ${term.en}`,
            evidence: [...evidence, { sentenceId: item.sentence.id, relation: item.relation, surface: kw }],
          };
        }
      }
    }
    return {
      kind: 'ambiguous',
      label: '待复核',
      confidence: 'low',
      detail: `「${hit.text}」可能有多义；上下文窗口（前 2 句 / 后 1 句）未见「${term.en}」的完整形式或语境关键词，按字面匹配并标记待复核`,
      evidence,
    };
  }

  // 5) 邻句语境：窗口内同领域术语的确认
  const domain = term.domain;
  if (domain) {
    for (const item of win) {
      for (const otherHit of item.sentence.hits || []) {
        if (otherHit.termId === hit.termId) continue;
        const otherTerm = termsById.get(otherHit.termId);
        if (!otherTerm || otherTerm.domain !== domain) continue;
        const where = windowWhere(item, '同句');
        return {
          kind: 'domain-context',
          label: '邻句语境',
          confidence: 'medium',
          detail: `${where}出现「${otherTerm.en}」（同领域：${domain}），确认此处「${hit.text}」指 ${term.en}`,
          evidence: [...evidence, { sentenceId: item.sentence.id, relation: item.relation === 'same' ? 'same' : `${item.relation}${item.distance}`, surface: otherHit.text }],
        };
      }
    }
  }

  // 6) 窗口内没有更多证据
  return {
    kind: 'literal',
    label: '字面匹配',
    confidence: 'medium',
    detail: `上下文窗口（前 2 句 / 后 1 句）未见完整形式，按别名「${hit.text}」字面匹配`,
    evidence,
  };
}

/** 窗口对象的简洁显示辅助（供 UI / 导出复用）。 */
export function windowSummary(sentence) {
  const text = String(sentence?.en || '').trim();
  return text.length > 72 ? `${text.slice(0, 69)}…` : text;
}
