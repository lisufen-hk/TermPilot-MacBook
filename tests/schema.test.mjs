import test from 'node:test';
import assert from 'node:assert/strict';
import { GLOSSARY } from '../data/glossary.js';
import { TED_SCENARIO, HK_SCENARIO } from '../data/scenarios.js';
import { createMatcher, aliasesForTerm } from '../src/core/matcher.js';
import { buildTimeline } from '../src/core/timeline.js';
import { buildHotwords, hotwordStats, hotwordsText } from '../src/core/hotwords.js';
import { buildTranscriptSchema, SCHEMA_ID, PROMPT_LATENCY_MS } from '../src/core/schema.js';

const matcher = createMatcher(GLOSSARY);
const tedTimeline = buildTimeline(TED_SCENARIO, matcher);
const hkTimeline = buildTimeline(HK_SCENARIO, matcher);
const glossaryById = new Map(GLOSSARY.map((t) => [t.id, t]));

test('hotwords expand the glossary into a deduplicated ASR hotword list', () => {
  const expectedAliases = GLOSSARY.reduce((n, t) => n + aliasesForTerm(t).length, 0);
  const entries = buildHotwords(GLOSSARY);
  assert.equal(entries.length, expectedAliases);
  assert.equal(new Set(entries.map((e) => e.normalized)).size, entries.length, 'hotwords must be unique');
  assert.equal(hotwordStats(entries).terms, GLOSSARY.length);
  assert.equal(hotwordStats(entries).hotwords, expectedAliases);
  for (const t of GLOSSARY) {
    assert.ok(entries.some((e) => e.term_id === t.id), `${t.id} missing from hotwords`);
  }
  assert.ok(entries.some((e) => e.hotword === 'AIRDI' && e.term_id === 'hong-kong-ai-rd-institute' && e.kind === 'abbr'));
  assert.equal(entries.length, 196, '84 glossary terms expand to 196 hotwords');
  assert.ok(entries.some((e) => e.hotword === 'NLP' && e.term_id === 'natural-language-processing' && e.kind === 'abbr'));
  assert.ok(entries.some((e) => e.hotword === 'healthcare' && e.term_id === 'healthcare' && e.kind === 'en'));
  assert.ok(entries.some((e) => e.hotword === 'National AI+ Initiative' && e.term_id === 'ai-plus-initiative' && e.kind === 'variant'));
  assert.ok(hotwordStats(entries).withAbbr > 0);
  const lines = hotwordsText(entries).trim().split('\n');
  assert.equal(lines.length, expectedAliases);
  assert.ok(lines.includes('AIRDI'));
});

test('transcript schema uses Who / When / What with term IDs, ms timestamps and prompt latency', () => {
  const schema = buildTranscriptSchema(HK_SCENARIO, hkTimeline, glossaryById);
  assert.equal(schema.schema, SCHEMA_ID);
  assert.equal(schema.scenario.id, 'hk-ai-education-forum');
  assert.equal(schema.scenario.duration_ms, Math.round(HK_SCENARIO.duration * 1000));
  assert.equal(schema.participants.length, 1);
  assert.equal(schema.participants[0].id, 'spk-01');
  assert.equal(schema.participants[0].name, '李家超（John Lee）');
  assert.ok(schema.participants[0].role.includes('行政长官'));
  assert.equal(schema.segments.length, 11);

  const first = schema.segments[0];
  assert.equal(first.id, 'h01');
  assert.equal(first.speaker, '李家超（John Lee）');
  assert.equal(first.speaker_id, 'spk-01');
  assert.equal(first.start_ms, 500);
  assert.equal(first.end_ms, 9300);
  assert.equal(first.text, HK_SCENARIO.sentences[0].en);
  assert.equal(first.zh_reference, HK_SCENARIO.sentences[0].zh);
  assert.ok(Array.isArray(first.terms) && first.terms.length === 2);
  assert.deepEqual(first.terms.map((t) => t.term_id), ['ai-plus-initiative', 'artificial-intelligence']);
  for (const term of first.terms) {
    assert.equal(term.prompt_latency_ms, PROMPT_LATENCY_MS);
    assert.equal(PROMPT_LATENCY_MS, 300);
    assert.ok(term.surface && term.surface.length > 0);
    assert.ok(Number.isInteger(term.start_ms) && Number.isInteger(term.end_ms));
    assert.ok(term.start_ms >= first.start_ms && term.end_ms <= first.end_ms && term.end_ms > term.start_ms, `term timing ${term.term_id}`);
    assert.ok(term.zh_mandarin && term.zh_cantonese);
    assert.ok(term.context && term.context.kind && term.context.label && term.context.detail);
  }

  let prevEnd = -1;
  for (const seg of schema.segments) {
    assert.ok(seg.start_ms >= prevEnd, `${seg.id} overlaps previous segment`);
    assert.ok(seg.end_ms > seg.start_ms);
    assert.ok(seg.speaker_id && seg.speaker && seg.text && seg.zh_reference);
    for (const term of seg.terms) {
      assert.ok(term.start_ms >= seg.start_ms && term.end_ms <= seg.end_ms, `${seg.id}/${term.term_id} outside segment`);
    }
    prevEnd = seg.end_ms;
  }
  assert.equal(schema.segments.reduce((n, s) => n + s.terms.length, 0), hkTimeline.hits.length);

  const tedSchema = buildTranscriptSchema(TED_SCENARIO, tedTimeline, glossaryById);
  assert.equal(tedSchema.segments.length, 20);
  assert.equal(tedSchema.participants.length, 1);
  assert.equal(tedSchema.participants[0].name, 'Sal Khan');
  assert.equal(tedSchema.segments.reduce((n, s) => n + s.terms.length, 0), 24);
  assert.ok(JSON.stringify(schema).length > 1000);
});
