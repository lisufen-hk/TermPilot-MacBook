import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatcher, normalizeForMatch } from '../src/core/matcher.js';

const SAMPLE = [
  { id: 'ai', en: 'artificial intelligence', abbr: 'AI', variants: ['artificially intelligent'] },
  { id: 'llm', en: 'large language model', abbr: 'LLM', variants: ['large language models', 'LLMs'] },
  { id: 'tutor', en: 'tutor', abbr: '', variants: ['tutors'] },
  { id: 'personal-tutor', en: 'personal tutor', abbr: '', variants: ['super tutor'] },
  { id: 'one-to-one', en: 'one-to-one tutoring', abbr: '', variants: ['1-to-1 tutoring', '1-to-1 to tutoring', '1-to-1'] },
  { id: 'tutoring', en: 'tutoring', abbr: '', variants: [] },
  { id: 'pdpo', en: 'Personal Data (Privacy) Ordinance', abbr: 'PDPO', variants: [] },
];

test('normalizeForMatch keeps string length intact', () => {
  const inputs = ['AI-powered tool', 'It’s a “test” — really', 'K–12 education', 'A  B'];
  for (const input of inputs) {
    assert.equal(normalizeForMatch(input).length, input.length);
  }
  assert.equal(normalizeForMatch('AI-powered'), 'ai powered');
  assert.equal(normalizeForMatch('It’s'), "it's");
});

test('matches abbreviations and full forms case-insensitively', () => {
  const m = createMatcher(SAMPLE);
  const hits = m.find('Students use AI. Artificial intelligence is everywhere.');
  assert.deepEqual(hits.map((h) => h.termId), ['ai', 'ai']);
  assert.equal(hits[0].text, 'AI');
  assert.equal(hits[1].text, 'Artificial intelligence');
});

test('respects word boundaries and avoids false positives', () => {
  const m = createMatcher(SAMPLE);
  assert.deepEqual(m.find('She said the trainee trained in Spain.'), []);
  assert.deepEqual(m.find('AI-powered tutors').map((h) => h.termId), ['ai', 'tutor']);
});

test('matches variants, plural forms and abbreviations', () => {
  const m = createMatcher(SAMPLE);
  assert.deepEqual(m.find('LLMs are large language models.').map((h) => h.termId), ['llm', 'llm']);
  assert.deepEqual(m.find('one-to-one tutoring and 1-to-1 sessions').map((h) => h.termId), ['one-to-one', 'one-to-one']);
  assert.deepEqual(m.find('PDPO and the Personal Data (Privacy) Ordinance').map((h) => h.termId), ['pdpo', 'pdpo']);
});

test('prefers the longest non-overlapping match', () => {
  const m = createMatcher(SAMPLE);
  const hits = m.find('Every student gets a personal tutor, not just a tutor.');
  assert.deepEqual(hits.map((h) => h.termId), ['personal-tutor', 'tutor']);
  assert.deepEqual(m.find('a super tutor').map((h) => h.termId), ['personal-tutor']);
  assert.deepEqual(m.find('personal 1-to-1 to tutoring').map((h) => h.termId), ['one-to-one']);
});

test('hyphen and dash variants normalize to the same match', () => {
  const m = createMatcher(SAMPLE);
  assert.deepEqual(m.find('Personal Data (Privacy) Ordinance').map((h) => h.termId), ['pdpo']);
  assert.deepEqual(m.find('Large Language Models').map((h) => h.termId), ['llm']);
});

test('segments reconstruct the original text and flag term spans', () => {
  const m = createMatcher(SAMPLE);
  const text = 'A personal tutor uses AI!';
  const segs = m.segments(text);
  assert.equal(segs.map((s) => s.text).join(''), text);
  assert.deepEqual(segs.filter((s) => s.type === 'term').map((s) => s.termId), ['personal-tutor', 'ai']);
  assert.equal(text.slice(segs[1].start, segs[1].end), segs[1].text);
});

test('count returns non-overlapping occurrence counts', () => {
  const m = createMatcher(SAMPLE);
  const counts = m.count('AI and artificial intelligence help a personal tutor and a tutor.');
  assert.equal(counts.ai, 2);
  assert.equal(counts['personal-tutor'], 1);
  assert.equal(counts.tutor, 1);
});

test('createMatcher rejects duplicate aliases across terms', () => {
  assert.throws(
    () => createMatcher([
      { id: 'a', en: 'guardrail', abbr: '', variants: [] },
      { id: 'b', en: 'guardrails', abbr: '', variants: ['guardrail'] },
    ]),
    /duplicate alias/i,
  );
});
