import test from 'node:test';
import assert from 'node:assert/strict';
import { GLOSSARY } from '../data/glossary.js';
import { TED_SCENARIO, HK_SCENARIO } from '../data/scenarios.js';
import { createMatcher } from '../src/core/matcher.js';
import { buildTimeline } from '../src/core/timeline.js';
import { CONTEXT_KINDS } from '../src/core/context.js';

const matcher = createMatcher(GLOSSARY);
const tedTimeline = buildTimeline(TED_SCENARIO, matcher);
const hkTimeline = buildTimeline(HK_SCENARIO, matcher);

const hitOf = (timeline, sentenceId, termId) => timeline.hits.find((h) => h.sentenceId === sentenceId && h.termId === termId);

test('every hit carries a rolling-context basis without changing hit counts', () => {
  assert.equal(tedTimeline.hits.length, 24);
  assert.equal(hkTimeline.hits.length, 21);
  for (const tl of [tedTimeline, hkTimeline]) {
    for (const h of tl.hits) {
      const c = h.context;
      assert.ok(c, `${h.sentenceId}/${h.termId} missing context basis`);
      assert.ok(CONTEXT_KINDS.includes(c.kind), `${h.sentenceId}/${h.termId} unknown kind ${c.kind}`);
      assert.ok(typeof c.label === 'string' && c.label.length > 0);
      assert.ok(typeof c.detail === 'string' && c.detail.length > 0);
      assert.ok(['high', 'medium', 'low'].includes(c.confidence), `${h.sentenceId}/${h.termId} confidence`);
      assert.ok(Array.isArray(c.evidence), 'context evidence should be an array');
    }
  }
});

test('full forms are labelled as 完整形式 (AIRDI long name)', () => {
  const h = hitOf(hkTimeline, 'h02', 'hong-kong-ai-rd-institute');
  assert.ok(h);
  assert.equal(h.context.kind, 'full-form');
  assert.equal(h.context.label, '完整形式');
  assert.equal(h.context.confidence, 'high');
  assert.ok(h.context.detail.includes('Hong Kong Artificial Intelligence Research and Development Institute'));
  assert.ok(h.context.detail.includes('AIRDI'));
});

test('short forms are resolved against previous sentences (AI+, R&D, 1-to-1, 2 sigma)', () => {
  const aiPlus = hitOf(hkTimeline, 'h03', 'ai-plus-initiative');
  assert.equal(aiPlus.context.kind, 'coref-prev');
  assert.equal(aiPlus.context.label, '前文呼应');
  assert.ok(aiPlus.context.detail.includes('National AI+ Initiative'), aiPlus.context.detail);
  assert.ok(aiPlus.context.detail.includes('h01'), aiPlus.context.detail);

  const rd = hitOf(hkTimeline, 'h03', 'research-and-development');
  assert.equal(rd.context.kind, 'coref-prev');
  assert.ok(rd.context.detail.includes('Research and Development'), rd.context.detail);
  assert.ok(rd.context.detail.includes('h02'), rd.context.detail);

  const oneToOne = hitOf(tedTimeline, 't14', 'one-to-one-tutoring');
  assert.equal(oneToOne.context.kind, 'coref-prev');
  assert.ok(oneToOne.context.detail.includes('t13'), oneToOne.context.detail);
  assert.ok(oneToOne.context.detail.includes('1-to-1 to tutoring'), oneToOne.context.detail);

  const twoSigma = hitOf(tedTimeline, 't11', 'two-sigma-problem');
  assert.equal(twoSigma.context.kind, 'coref-prev');
  assert.ok(twoSigma.context.detail.includes('t10'), twoSigma.context.detail);
  assert.ok(twoSigma.context.detail.includes('2 sigma problem'), twoSigma.context.detail);
});

test('same-sentence long forms and neighbour-domain evidence are used when no cross-sentence full form exists', () => {
  const twoSigma10 = hitOf(tedTimeline, 't10', 'two-sigma-problem');
  assert.equal(twoSigma10.context.kind, 'coref-same');
  assert.equal(twoSigma10.context.label, '本句呼应');
  assert.ok(twoSigma10.context.detail.includes('2 sigma problem'), twoSigma10.context.detail);

  const aiH08 = hitOf(hkTimeline, 'h08', 'artificial-intelligence');
  assert.equal(aiH08.context.kind, 'domain-context');
  assert.equal(aiH08.context.label, '邻句语境');
  assert.ok(aiH08.context.detail.includes('h07'), aiH08.context.detail);
  assert.ok(aiH08.context.detail.includes('生成式 AI'), aiH08.context.detail);
});

test('rolling window links an abbreviation in a later sentence to the full form earlier', () => {
  const miniGlossary = [
    { id: 'hong-kong-ai-rd-institute', en: 'Hong Kong Artificial Intelligence Research and Development Institute', abbr: 'AIRDI', variants: [], domain: '香港场景' },
  ];
  const miniMatcher = createMatcher(miniGlossary);
  const tl = buildTimeline({
    id: 'mini',
    duration: 20,
    sentences: [
      { id: 'm1', start: 0, end: 8, speaker: 'A', en: 'The Hong Kong Artificial Intelligence Research and Development Institute opens this year.' },
      { id: 'm2', start: 9, end: 15, speaker: 'A', en: 'AIRDI will train teachers.' },
    ],
  }, miniMatcher);
  const abbrHit = tl.hits.find((h) => h.sentenceId === 'm2');
  assert.equal(abbrHit.termId, 'hong-kong-ai-rd-institute');
  assert.equal(abbrHit.context.kind, 'coref-prev');
  assert.equal(abbrHit.context.label, '前文呼应');
  assert.ok(abbrHit.context.detail.includes('m1'));
});

test('ambiguous short aliases are verified with context keywords or flagged for review', () => {
  const miniGlossary = [
    { id: 'coding', en: 'coding', abbr: '', variants: ['code'], domain: '教育技术' },
    { id: 'computer-programming', en: 'computer programming', abbr: '', variants: [], domain: '教育技术' },
  ];
  const miniMatcher = createMatcher(miniGlossary);
  const run = (sentences) => buildTimeline({
    id: 'mini-code',
    duration: 20,
    sentences: sentences.map((en, i) => ({ id: `c${i + 1}`, start: i * 8, end: i * 8 + 6, speaker: 'A', en })),
  }, miniMatcher).hits.find((h) => h.termId === 'coding');

  const ambiguous = run(['The school adopted a new code of conduct.', 'Teachers reviewed it carefully.']);
  assert.equal(ambiguous.context.kind, 'ambiguous');
  assert.equal(ambiguous.context.label, '待复核');
  assert.equal(ambiguous.context.confidence, 'low');

  const confirmed = run(['Students learn to code in computer class.', 'They practise every week.']);
  assert.equal(confirmed.context.kind, 'keyword-context');
  assert.equal(confirmed.context.label, '上下文词义');
  assert.ok(['high', 'medium'].includes(confirmed.context.confidence));
  assert.ok(confirmed.context.detail.includes('computer') || confirmed.context.detail.includes('program'), confirmed.context.detail);
});
