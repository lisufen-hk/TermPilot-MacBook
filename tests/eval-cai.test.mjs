import test from 'node:test';
import assert from 'node:assert/strict';
import { GLOSSARY } from '../data/glossary.js';
import { createMatcher } from '../src/core/matcher.js';
import { normalizeWords, computeWer, evaluateTerms, extractHypothesis } from '../scripts/eval-cai.mjs';

const matcher = createMatcher(GLOSSARY);
// 与 docs/mic-test-sentences.txt 相同的朗读稿，用于验证 --ref 模式下的术语评测
const refText = [
  'Artificial intelligence is transforming modern healthcare.',
  'Machine learning can improve medical diagnosis.',
  'Recent advances in natural language processing and neural networks have significantly improved machine translation.',
  'Speech recognition and deep learning are changing how interpreters work.',
  'An algorithm can suggest the right Chinese term in real time.',
].join(' ');
const refTimeline = { hits: matcher.find(refText) };

test('normalizeWords lowercases, strips punctuation and splits hyphenated tokens', () => {
  assert.deepEqual(normalizeWords("Hello, WORLD! It's a 1-to-1 class."), ['hello', 'world', "it's", 'a', '1', 'to', '1', 'class']);
  assert.deepEqual(normalizeWords('  '), []);
});

test('computeWer returns exact substitution / deletion / insertion counts', () => {
  assert.equal(computeWer('artificial intelligence is transforming healthcare', 'artificial intelligence is transforming healthcare').wer, 0);
  const sub = computeWer('machine learning can improve diagnosis', 'machine learning can improve treatment');
  assert.equal(sub.substitutions, 1);
  assert.equal(sub.errors, 1);
  assert.equal(sub.deletions, 0);
  assert.equal(sub.insertions, 0);
  assert.ok(Math.abs(sub.wer - 1 / 5) < 1e-9);
  const del = computeWer('natural language processing and neural networks', 'natural language processing neural networks');
  assert.equal(del.deletions, 1);
  assert.equal(del.errors, 1);
  const ins = computeWer('speech recognition and deep learning', 'speech recognition and very deep learning');
  assert.equal(ins.insertions, 1);
  assert.equal(ins.errors, 1);
  const empty = computeWer('', 'some words');
  assert.equal(empty.wer, 1);
});

test('evaluateTerms measures term recall, precision, misses and extras', () => {
  const perfect = evaluateTerms(refTimeline, matcher, refText);
  assert.equal(perfect.expected.length, 10);
  assert.equal(perfect.recall, 1);
  assert.equal(perfect.precision, 1);
  assert.equal(perfect.misses.length, 0);
  assert.equal(perfect.extras.length, 0);

  const partial = evaluateTerms(
    refTimeline,
    matcher,
    'Artificial intelligence is transforming modern healthcare. Machine learning can improve medical diagnosis. Deep learning is useful. A personal tutor helps.',
  );
  assert.ok(partial.misses.includes('natural-language-processing'));
  assert.ok(partial.misses.includes('neural-network'));
  assert.ok(partial.hits.includes('healthcare') && partial.hits.includes('diagnosis') && partial.hits.includes('deep-learning'));
  assert.deepEqual(partial.extras, ['personal-tutor']);
  assert.ok(Math.abs(partial.recall - 0.5) < 1e-9);
  assert.ok(Math.abs(partial.precision - 5 / 6) < 1e-9);
});

test('extractHypothesis handles mic-session JSON and plain text', () => {
  const mic = extractHypothesis({
    schema: 'termpilot.mic-session.v1',
    finals: [{ text: 'Artificial intelligence is transforming' }, { text: 'modern healthcare.' }],
    first_result_ms: 860,
    terms: [{ term_id: 'healthcare', ui_latency_ms: 4 }, { term_id: 'artificial-intelligence', ui_latency_ms: 2 }],
  });
  assert.equal(mic.text, 'Artificial intelligence is transforming modern healthcare.');
  assert.equal(mic.source, 'mic-session');
  assert.equal(mic.firstResultMs, 860);
  assert.equal(mic.avgUiLatencyMs, 3);
  assert.equal(mic.finals, 2);

  const plain = extractHypothesis('  Some transcript text. ');
  assert.equal(plain.source, 'text');
  assert.equal(plain.text, 'Some transcript text.');
  const jsonText = extractHypothesis({ text: 'hello world' });
  assert.equal(jsonText.text, 'hello world');
});
