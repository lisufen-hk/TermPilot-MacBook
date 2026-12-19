import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatcher } from '../src/core/matcher.js';
import { buildTimeline, stateAt, tokenizeWords } from '../src/core/timeline.js';

const GLOSSARY = [
  { id: 'ai', en: 'artificial intelligence', abbr: 'AI', variants: ['artificially intelligent'] },
  { id: 'tutor', en: 'tutor', abbr: '', variants: ['tutors'] },
  { id: 'guardrail', en: 'guardrail', abbr: '', variants: ['guardrails'] },
  { id: 'cheat', en: 'cheating', abbr: '', variants: ['cheat'] },
  { id: 'llm', en: 'large language model', abbr: 'LLM', variants: ['large language models'] },
];

const SCENARIO = {
  id: 'test',
  duration: 10,
  sentences: [
    {
      id: 's1',
      start: 1,
      end: 5,
      speaker: 'A',
      en: 'Students use AI to cheat, and guardrails matter.',
      zh: '学生用人工智能作弊，防护措施很重要。',
    },
    {
      id: 's2',
      start: 5.5,
      end: 9.5,
      speaker: 'B',
      en: 'A personal tutor explains large language models.',
      zh: '一位私人导师讲解大语言模型。',
    },
  ],
};

test('tokenizeWords keeps original characters and offsets', () => {
  const text = 'Hello,   world!  ';
  const tokens = tokenizeWords(text);
  assert.deepEqual(tokens.map((t) => t.text.trim()), ['Hello,', 'world!']);
  assert.equal(tokens.map((t) => t.text).join(''), text);
  assert.equal(tokens[0].start, 0);
  assert.equal(text.slice(tokens[1].start, tokens[1].end), tokens[1].text);
});

test('buildTimeline computes sentence hits with monotonic times', () => {
  const timeline = buildTimeline(SCENARIO, createMatcher(GLOSSARY));
  assert.equal(timeline.duration, 10);
  assert.equal(timeline.sentences.length, 2);
  const first = timeline.sentences[0];
  assert.deepEqual(first.hits.map((h) => h.termId), ['ai', 'cheat', 'guardrail']);
  for (let i = 1; i < first.hits.length; i++) {
    assert.ok(first.hits[i].time >= first.hits[i - 1].time);
    assert.ok(first.hits[i].time >= 1 && first.hits[i].time < 5);
  }
  const second = timeline.sentences[1];
  assert.deepEqual(second.hits.map((h) => h.termId), ['tutor', 'llm']);
  assert.ok(second.hits[0].time >= 5.5 && second.hits[1].time < 9.5);
  assert.equal(timeline.hits.length, 5);
});

test('stateAt before playback and in gaps has no active sentence', () => {
  const timeline = buildTimeline(SCENARIO, createMatcher(GLOSSARY));
  const t0 = stateAt(timeline, 0);
  assert.equal(t0.activeIndex, null);
  assert.equal(t0.revealedText, '');
  assert.equal(t0.hits.length, 0);
  assert.equal(t0.completedCount, 0);

  const gap = stateAt(timeline, 5.2);
  assert.equal(gap.activeIndex, null);
  assert.equal(gap.completedCount, 1);
  assert.equal(gap.hits.length, 3);
  assert.equal(gap.currentHit.termId, 'guardrail');
});

test('words are revealed progressively and the hit term is visible at hit time', () => {
  const timeline = buildTimeline(SCENARIO, createMatcher(GLOSSARY));
  const s1 = timeline.sentences[0];
  const firstHit = s1.hits[0];
  const before = stateAt(timeline, Math.max(1, firstHit.time - 0.01));
  assert.equal(before.activeIndex, 0);
  assert.equal(before.revealedText.includes('AI'), false);

  const at = stateAt(timeline, firstHit.time);
  assert.equal(at.activeIndex, 0);
  assert.ok(at.revealedText.includes('AI'));
  assert.equal(at.currentHit.termId, 'ai');
  assert.equal(at.hits.length, 1);

  const mid = stateAt(timeline, 3);
  assert.ok(mid.revealedCount > at.revealedCount && mid.revealedCount < s1.tokens.length);
  assert.ok(s1.en.startsWith(mid.revealedText));
});

test('stateAt is deterministic under seeking and holds completed sentence text', () => {
  const timeline = buildTimeline(SCENARIO, createMatcher(GLOSSARY));
  const a = stateAt(timeline, 6.5);
  const b = stateAt(timeline, 1);
  const c = stateAt(timeline, 6.5);
  assert.deepEqual(a.revealedText, c.revealedText);
  assert.deepEqual(a.hits.map((h) => h.termId), c.hits.map((h) => h.termId));
  assert.equal(b.activeIndex, 0);
  assert.equal(c.activeIndex, 1);
  assert.equal(c.completedCount, 1);
  const full1 = stateAt(timeline, 9.49);
  assert.equal(full1.activeIndex, 1);
  assert.equal(full1.revealedText, SCENARIO.sentences[1].en);
});

test('lookahead previews upcoming unique terms with ETA', () => {
  const timeline = buildTimeline(SCENARIO, createMatcher(GLOSSARY));
  const start = stateAt(timeline, 1.05, { lookahead: 2 });
  assert.equal(start.lookahead.length, 2);
  assert.ok(start.lookahead[0].eta > 0);
  assert.ok(start.lookahead[0].time <= start.lookahead[1].time);
  assert.notEqual(start.lookahead[0].termId, start.lookahead[1].termId);

  const nearEnd = stateAt(timeline, 9.6);
  assert.equal(nearEnd.activeIndex, null);
  assert.equal(nearEnd.lookahead.length, 0);
  assert.deepEqual(nearEnd.hits.map((h) => h.termId), ['ai', 'cheat', 'guardrail', 'tutor', 'llm']);
});

test('stateAt reports ended at the end of the timeline', () => {
  const timeline = buildTimeline(SCENARIO, createMatcher(GLOSSARY));
  const end = stateAt(timeline, 10);
  assert.equal(end.ended, true);
  assert.equal(end.activeIndex, null);
  assert.equal(end.completedCount, 2);
  assert.equal(end.hits.length, 5);
  assert.equal(stateAt(timeline, 99).ended, true);
  assert.equal(stateAt(timeline, 99).time, 10);
});

test('buildTimeline rejects overlapping or unordered sentences', () => {
  const matcher = createMatcher(GLOSSARY);
  assert.throws(() => buildTimeline({
    duration: 5,
    sentences: [{ id: 'a', start: 2, end: 4, en: 'AI', zh: '人工智能' }, { id: 'b', start: 3, end: 5, en: 'AI', zh: '人工智能' }],
  }, matcher), /overlap|order/i);
  assert.throws(() => buildTimeline({
    duration: 5,
    sentences: [{ id: 'a', start: 4, end: 2, en: 'AI', zh: '人工智能' }],
  }, matcher), /start|end/i);
});
