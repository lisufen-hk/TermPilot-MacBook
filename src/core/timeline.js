/**
 * 模拟实时引擎的时间轴计算（纯函数）。
 * 任意时刻 t 的转写进度、术语命中历史、当前术语与前瞻全部由 t 决定，
 * 因此拖动、暂停、倍速、重播不会产生状态漂移。
 */

import { resolveHitContext } from './context.js';

const EPS = 1e-9;

/** 把英文切成带尾随空白的词块，保留原始字符与下标。 */
export function tokenizeWords(text) {
  const tokens = [];
  const re = /\S+\s*/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    tokens.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  }
  return tokens;
}

/**
 * @param {{id:string,duration:number,sentences:Array}} scenario
 * @param {{find:Function}} matcher  createMatcher() 的返回值
 */
export function buildTimeline(scenario, matcher) {
  const duration = Number(scenario?.duration);
  if (!(duration > 0)) throw new Error('Scenario duration must be a positive number');

  let prevEnd = -Infinity;
  const sentences = (scenario.sentences || []).map((s, index) => {
    const start = Number(s.start);
    const end = Number(s.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      throw new Error(`Sentence ${s.id || index}: start must be before end`);
    }
    if (start < prevEnd - EPS) {
      throw new Error(`Sentence ${s.id || index}: overlaps previous sentence or is out of order`);
    }
    if (end > duration + EPS) {
      throw new Error(`Sentence ${s.id || index}: ends after scenario duration`);
    }
    prevEnd = end;

    const tokens = tokenizeWords(s.en);
    const matches = matcher.find(s.en);
    const seen = new Set();
    const hits = [];
    for (const m of matches) {
      if (seen.has(m.termId)) continue;
      seen.add(m.termId);
      let wordIndex = tokens.findIndex((tok) => m.start >= tok.start && m.start < tok.end);
      if (wordIndex < 0) wordIndex = 0;
      const fraction = tokens.length > 0 ? wordIndex / tokens.length : 0;
      hits.push({
        termId: m.termId,
        sentenceIndex: index,
        sentenceId: s.id,
        time: start + fraction * (end - start),
        wordIndex,
        text: m.text,
        start: m.start,
        end: m.end,
      });
    }
    hits.sort((a, b) => a.time - b.time || a.start - b.start);

    return { ...s, index, start, end, tokens, matches, hits };
  });

  // 滚动上下文消歧：为每条命中附加「上下文依据」（不增删命中）
  const termsById = matcher?.terms instanceof Map ? matcher.terms : new Map();
  for (const s of sentences) {
    for (const h of s.hits) {
      const term = termsById.get(h.termId);
      h.context = term
        ? resolveHitContext(sentences, s.index, h, term, termsById)
        : {
            kind: 'literal',
            label: '字面匹配',
            confidence: 'medium',
            detail: `上下文窗口（前 2 句 / 后 1 句）未见完整形式，按别名「${h.text}」字面匹配`,
            evidence: [{ sentenceId: s.id, relation: 'self', surface: h.text }],
          };
    }
  }

  const hits = sentences
    .flatMap((s) => s.hits)
    .sort((a, b) => a.time - b.time || a.sentenceIndex - b.sentenceIndex || a.start - b.start);

  return {
    scenarioId: scenario.id,
    duration,
    sentences,
    hits,
    totalHits: hits.length,
  };
}

/**
 * 计算时刻 t 的完整界面状态。
 * @param {ReturnType<typeof buildTimeline>} timeline
 * @param {number} time 秒
 * @param {{lookahead?:number}} options
 */
export function stateAt(timeline, time, { lookahead = 3 } = {}) {
  const raw = Number.isFinite(Number(time)) ? Number(time) : 0;
  const t = Math.min(Math.max(raw, 0), timeline.duration);

  let activeIndex = null;
  let revealedCount = 0;
  let revealedText = '';

  for (const s of timeline.sentences) {
    if (t >= s.start - EPS && t < s.end - EPS) {
      activeIndex = s.index;
      const n = s.tokens.length;
      if (n === 0) break;
      const p = (t - s.start) / (s.end - s.start);
      revealedCount = Math.min(n, Math.max(1, Math.floor(p * n) + 1));
      revealedText = s.tokens
        .slice(0, revealedCount)
        .map((tok) => tok.text)
        .join('')
        .trimEnd();
      break;
    }
  }

  const completedCount = timeline.sentences.filter((s) => s.end <= t + EPS).length;
  const hits = timeline.hits.filter((h) => h.time <= t + EPS);
  const currentHit = hits.length > 0 ? hits[hits.length - 1] : null;

  const upcoming = timeline.hits.filter((h) => h.time > t + EPS);
  const preview = [];
  const seen = new Set(currentHit ? [currentHit.termId] : []);
  for (const h of upcoming) {
    if (seen.has(h.termId)) continue;
    seen.add(h.termId);
    preview.push({ ...h, eta: Math.max(0, h.time - t) });
    if (preview.length >= lookahead) break;
  }

  return {
    time: t,
    activeIndex,
    activeSentence: activeIndex === null ? null : timeline.sentences[activeIndex],
    revealedCount,
    revealedText,
    completedCount,
    hits,
    currentHit,
    lookahead: preview,
    ended: t >= timeline.duration - EPS,
  };
}
