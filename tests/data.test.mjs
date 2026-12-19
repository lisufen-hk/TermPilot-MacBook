import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLOSSARY, GLOSSARY_RAW, DOMAINS, CANDIDATE_SOURCE } from '../data/glossary.js';
import { GLOSSARY_STATS, CORPUS_STATS } from '../data/glossary-stats.js';
import { SCENARIOS, TED_SCENARIO, HK_SCENARIO } from '../data/scenarios.js';
import { TED_FULL_TRANSCRIPT } from '../data/ted-full-talk.js';
import { createMatcher, aliasesForTerm } from '../src/core/matcher.js';
import { buildTimeline } from '../src/core/timeline.js';
import { buildHotwords, hotwordsText } from '../src/core/hotwords.js';
import { buildTranscriptSchema, SCHEMA_ID } from '../src/core/schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CJK = /[一-鿿]/;

const matcher = createMatcher(GLOSSARY_RAW);
const tedTimeline = buildTimeline(TED_SCENARIO, matcher);
const hkTimeline = buildTimeline(HK_SCENARIO, matcher);

test('glossary has 40–100 entries with unique ids and valid domains', () => {
  assert.ok(GLOSSARY.length >= 40 && GLOSSARY.length <= 100, `unexpected glossary size ${GLOSSARY.length}`);
  const ids = GLOSSARY.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  const domains = new Set(GLOSSARY.map((t) => t.domain));
  for (const d of DOMAINS) assert.ok(domains.has(d), `domain ${d} has no terms`);
  for (const t of GLOSSARY) assert.ok(DOMAINS.includes(t.domain), `unknown domain ${t.domain}`);
});

test('every glossary entry carries all required bilingual fields', () => {
  for (const t of GLOSSARY) {
    for (const field of ['id', 'domain', 'en', 'zhMandarin', 'zhCantonese', 'definition', 'exampleEn', 'exampleZh', 'source']) {
      assert.equal(typeof t[field], 'string', `${t.id}.${field} should be a string`);
      assert.ok(t[field].trim().length > 0, `${t.id}.${field} is empty`);
    }
    assert.equal(typeof t.abbr, 'string');
    assert.ok(Array.isArray(t.variants), `${t.id}.variants should be an array`);
    assert.ok(t.zhMandarin !== t.en, `${t.id} needs a Chinese Mandarin rendering`);
    assert.ok(CJK.test(t.zhMandarin), `${t.id}.zhMandarin missing Chinese characters`);
    assert.ok(CJK.test(t.zhCantonese), `${t.id}.zhCantonese missing Chinese characters`);
    assert.ok(CJK.test(t.definition), `${t.id}.definition missing Chinese characters`);
    assert.ok(CJK.test(t.exampleZh), `${t.id}.exampleZh missing Chinese characters`);
    assert.ok(Number.isInteger(t.difficulty) && t.difficulty >= 1 && t.difficulty <= 5, `${t.id} difficulty`);
    for (const boolField of ['inClip', 'inHkExcerpt', 'inExcerpt', 'attested', 'candidate']) {
      assert.equal(typeof t[boolField], 'boolean', `${t.id}.${boolField} should be boolean`);
    }
    assert.equal(typeof t.freq, 'number');
    assert.equal(typeof t.freqTed, 'number');
    assert.equal(typeof t.freqHk, 'number');
    assert.ok(aliasesForTerm(t).length >= 1);
  }
});

test('attested and candidate terms are consistent with computed corpus stats', () => {
  const tedCounts = matcher.count(TED_FULL_TRANSCRIPT);
  const hkCounts = matcher.count(HK_SCENARIO.sentences.map((s) => s.en).join(' '));
  const clipIds = new Set(tedTimeline.hits.map((h) => h.termId));
  const hkIds = new Set(hkTimeline.hits.map((h) => h.termId));

  for (const t of GLOSSARY) {
    const expected = {
      freqTed: tedCounts[t.id] || 0,
      freqHk: hkCounts[t.id] || 0,
      inClip: clipIds.has(t.id),
      inHkExcerpt: hkIds.has(t.id),
    };
    assert.equal(t.freqTed, expected.freqTed, `${t.id} freqTed stale`);
    assert.equal(t.freqHk, expected.freqHk, `${t.id} freqHk stale`);
    assert.equal(t.freq, expected.freqTed + expected.freqHk, `${t.id} freq stale`);
    assert.equal(t.inClip, expected.inClip, `${t.id} inClip stale`);
    assert.equal(t.inHkExcerpt, expected.inHkExcerpt, `${t.id} inHkExcerpt stale`);
    assert.equal(t.inExcerpt, expected.inClip || expected.inHkExcerpt, `${t.id} inExcerpt stale`);
    assert.equal(t.attested, t.freq > 0, `${t.id} attested flag wrong`);
    assert.equal(t.candidate, t.freq === 0, `${t.id} candidate flag wrong`);
    if (t.candidate) {
      assert.equal(t.inExcerpt, false, `${t.id} is a candidate but appears in an excerpt`);
      assert.equal(t.source, CANDIDATE_SOURCE, `${t.id} candidate source must be the candidate label`);
    } else {
      assert.ok(t.freq >= 1, `${t.id} is attested but freq is zero`);
      assert.notEqual(t.source, CANDIDATE_SOURCE, `${t.id} attested term still labelled as candidate`);
    }
    assert.deepEqual(GLOSSARY_STATS[t.id], {
      freq: t.freq,
      freqTed: t.freqTed,
      freqHk: t.freqHk,
      inClip: t.inClip,
      inHkExcerpt: t.inHkExcerpt,
      attested: t.attested,
      candidate: t.candidate,
    });
  }
  assert.equal(CORPUS_STATS.glossaryCount, GLOSSARY.length);
  assert.equal(CORPUS_STATS.attestedCount, GLOSSARY.filter((t) => t.attested).length);
  assert.equal(CORPUS_STATS.candidateCount, GLOSSARY.filter((t) => t.candidate).length);
  assert.ok(CORPUS_STATS.attestedCount >= 40, 'should retain at least 40 attested terms');
  assert.ok(GLOSSARY.some((t) => t.candidate), 'expected candidate HK terms to be preserved');
});

test('TED excerpt is a 1–2 minute real clip with sentence-aligned reference translation', () => {
  assert.equal(TED_SCENARIO.kind, 'real-excerpt');
  assert.ok(TED_SCENARIO.duration >= 60 && TED_SCENARIO.duration <= 135, 'clip should be 1–2 minutes');
  assert.ok(TED_SCENARIO.sentences.length >= 12);
  assert.ok(TED_SCENARIO.license.includes('非商业'));
  assert.ok(TED_SCENARIO.audio && fs.existsSync(path.join(ROOT, TED_SCENARIO.audio)));

  let prev = 0;
  for (const s of TED_SCENARIO.sentences) {
    assert.ok(s.start >= prev, `${s.id} overlaps previous sentence`);
    assert.ok(s.end > s.start, `${s.id} has invalid duration`);
    assert.ok(s.end <= TED_SCENARIO.duration, `${s.id} exceeds clip duration`);
    assert.ok(s.en.trim().split(/\s+/).length >= 2, `${s.id} English text missing`);
    assert.ok(s.zh.trim().length >= 4 && CJK.test(s.zh), `${s.id} reference translation missing`);
    assert.notEqual(s.zh, s.en);
    assert.ok(s.speaker && s.speakerRole, `${s.id} speaker info missing`);
    assert.ok(Number.isInteger(s.difficulty) && s.difficulty >= 1 && s.difficulty <= 5);
    prev = s.end;
  }
});

test('TED excerpt hits enough glossary terms and every inClip flag is grounded', () => {
  assert.equal(tedTimeline.hits.length, CORPUS_STATS.ted.hits);
  assert.ok(tedTimeline.hits.length >= 20, `only ${tedTimeline.hits.length} term hits in clip`);
  const unique = new Set(tedTimeline.hits.map((h) => h.termId));
  assert.ok(unique.size >= 12, `only ${unique.size} unique terms in clip`);
  for (const id of ['artificial-intelligence', 'chatgpt', 'cheating', 'guardrail', 'personal-tutor', 'teaching-assistant', 'two-sigma-problem', 'standard-deviation', 'normal-distribution', 'khan-academy']) {
    assert.ok(unique.has(id), `expected clip hit: ${id}`);
  }
  for (const t of GLOSSARY.filter((x) => x.inClip)) {
    assert.ok(unique.has(t.id), `${t.id} marked inClip but never hit`);
  }
});

test('Hong Kong excerpt is a real HKSAR Government speech with official source and audio', () => {
  assert.equal(HK_SCENARIO.kind, 'real-excerpt');
  assert.equal(HK_SCENARIO.region, 'hk');
  assert.ok(HK_SCENARIO.audio && fs.existsSync(path.join(ROOT, HK_SCENARIO.audio)), 'HK audio missing');
  assert.ok(HK_SCENARIO.sourceUrl.startsWith('https://www.info.gov.hk/gia/general/202604/14/'));
  assert.ok(HK_SCENARIO.license.includes('Government of the Hong Kong Special Administrative Region'));
  assert.ok(HK_SCENARIO.license.includes('非商业'));
  assert.ok(HK_SCENARIO.attribution.includes('©'));
  assert.ok(HK_SCENARIO.sourceLabel && HK_SCENARIO.sourceLabel.includes('新闻稿'));
  assert.ok(HK_SCENARIO.videoUrl && HK_SCENARIO.videoUrl.includes('isd.wecast.hk/vod/?id=19038'));
  assert.ok(HK_SCENARIO.speaker.includes('香港特别行政区行政长官') && HK_SCENARIO.speaker.includes('李家超'));
  assert.equal(HK_SCENARIO.notice.includes('虚构'), false, 'HK notice must not claim fiction');
  assert.equal(HK_SCENARIO.notice.includes('模拟'), false, 'HK notice must not claim simulation');
  assert.ok(HK_SCENARIO.duration >= 95 && HK_SCENARIO.duration <= 125, `HK excerpt duration ${HK_SCENARIO.duration}`);
  assert.equal(HK_SCENARIO.sentences.length, 11);

  let prev = 0;
  for (const s of HK_SCENARIO.sentences) {
    assert.ok(s.start >= prev, `${s.id} overlaps previous sentence`);
    assert.ok(s.end > s.start, `${s.id} has invalid duration`);
    assert.ok(s.end <= HK_SCENARIO.duration, `${s.id} exceeds audio duration`);
    assert.ok(s.en.trim().split(/\s+/).length >= 3, `${s.id} English text missing`);
    assert.ok(s.zh.trim().length >= 4 && CJK.test(s.zh), `${s.id} reference translation missing`);
    assert.notEqual(s.zh, s.en);
    assert.ok(s.speaker.includes('John Lee') && s.speakerRole.includes('行政长官'), `${s.id} speaker info`);
    assert.equal(s.speaker.includes('模拟'), false);
    assert.ok(Number.isInteger(s.difficulty) && s.difficulty >= 1 && s.difficulty <= 5);
    prev = s.end;
  }
  assert.ok(HK_SCENARIO.sentences[0].en.startsWith('Hong Kong is taking forward the National AI+ Initiative'));
  assert.ok(HK_SCENARIO.sentences.at(-1).en.endsWith('digital transformation very much included.'));
});

test('Hong Kong excerpt hits 15 attested HK / AI terms and keeps candidate terms separate', () => {
  assert.equal(hkTimeline.hits.length, CORPUS_STATS.hk.hits);
  const unique = new Set(hkTimeline.hits.map((h) => h.termId));
  assert.ok(hkTimeline.hits.length >= 18, `only ${hkTimeline.hits.length} hits`);
  assert.ok(unique.size >= 14, `only ${unique.size} unique terms`);
  for (const id of [
    'ai-plus-initiative', 'hong-kong-ai-rd-institute', 'research-and-development', 'innohk',
    'hk-generative-ai-rd-center', 'hkchat', 'large-language-model', 'generative-ai', 'chatbot',
    'steam-education', 'publicly-funded-universities', 'hk-future-talents-scholarship',
    'digital-transformation', 'hksar-government', 'artificial-intelligence',
  ]) {
    assert.ok(unique.has(id), `expected HK hit: ${id}`);
  }
  for (const t of GLOSSARY.filter((x) => x.inHkExcerpt)) {
    assert.ok(unique.has(t.id), `${t.id} marked inHkExcerpt but never hit`);
  }
  // 旧虚构场景的制度术语保留为候选扩展词条，不得被误标为已实证
  for (const id of ['legco', 'pdpo', 'code-switching', 'pilot-scheme', 'simultaneous-interpreting']) {
    const t = GLOSSARY.find((x) => x.id === id);
    assert.equal(t.candidate, true, `${id} should be a candidate term`);
    assert.equal(t.freq, 0, `${id} should have zero demo-corpus frequency`);
    assert.equal(unique.has(id), false, `${id} must not be hit by the real speech`);
  }
});

test('interview task sample sentences resolve to the expected glossary terms', () => {
  const ids = (text) => matcher.find(text).map((x) => x.termId);
  const nlpSentence = ids('Recent advances in natural language processing and neural networks have significantly improved machine translation.');
  assert.ok(nlpSentence.includes('natural-language-processing') && nlpSentence.includes('neural-network') && nlpSentence.includes('machine-translation'), nlpSentence.join(','));
  const healthSentence = ids('Artificial intelligence is changing the healthcare industry.');
  assert.ok(healthSentence.includes('artificial-intelligence') && healthSentence.includes('healthcare'), healthSentence.join(','));
  const diagnosisSentence = ids('Machine learning can improve medical diagnosis.');
  assert.ok(diagnosisSentence.includes('machine-learning') && diagnosisSentence.includes('diagnosis'), diagnosisSentence.join(','));

  // 8 条新术语：healthcare 在香港演讲 h04 出现 1 次成为实证词条，其余 7 条为候选扩展
  const hc = GLOSSARY.find((t) => t.id === 'healthcare');
  assert.equal(hc.attested, true);
  assert.equal(hc.inHkExcerpt, true);
  assert.equal(hc.freqHk, 1);
  assert.equal(hc.candidate, false);
  for (const id of ['natural-language-processing', 'neural-network', 'machine-translation', 'speech-recognition', 'deep-learning', 'algorithm', 'diagnosis']) {
    const t = GLOSSARY.find((x) => x.id === id);
    assert.equal(t.candidate, true, `${id} should be candidate`);
    assert.equal(t.freq, 0);
    assert.equal(t.source, CANDIDATE_SOURCE);
    assert.ok(['语言技术', '医疗健康'].includes(t.domain), `${id} domain`);
  }
});

test('all scenarios build cleanly and cover every domain with attested terms', () => {
  assert.equal(SCENARIOS.length, 2);
  const covered = new Set();
  for (const sc of SCENARIOS) {
    assert.equal(sc.kind, 'real-excerpt');
    const tl = buildTimeline(sc, matcher);
    for (const h of tl.hits) covered.add(GLOSSARY.find((t) => t.id === h.termId).domain);
  }
  // 语言技术域目前只有候选扩展词条（真实语料未出现），含实证词条的领域都应被两段真实语料覆盖
  for (const d of DOMAINS) {
    const attested = GLOSSARY.some((t) => t.domain === d && t.attested);
    if (attested) assert.ok(covered.has(d), `no hits in attested domain ${d}`);
    assert.ok(GLOSSARY.some((t) => t.domain === d), `domain ${d} has no terms`);
  }
  assert.equal(covered.has('语言技术'), false, 'language-technology terms should stay candidate-only for now');
});

test('exported files exist, carry a BOM where needed, and mirror the source data', () => {
  const glossaryCsv = fs.readFileSync(path.join(ROOT, 'exports/glossary.csv'), 'utf8');
  assert.ok(glossaryCsv.startsWith('﻿'), 'glossary.csv should start with UTF-8 BOM');
  const lines = glossaryCsv.trim().split('\r\n');
  assert.equal(lines.length, GLOSSARY.length + 1, 'glossary.csv row count');
  for (const col of ['zh_mandarin', 'zh_cantonese_hk', 'freq', 'in_clip', 'in_hk_excerpt', 'in_excerpt', 'attested', 'candidate']) {
    assert.ok(lines[0].includes(col), `glossary.csv missing column ${col}`);
  }

  const glossaryJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'exports/glossary.json'), 'utf8'));
  assert.equal(glossaryJson.terms.length, GLOSSARY.length);
  assert.equal(glossaryJson.terms[0].zhCantonese, GLOSSARY[0].zhCantonese);
  assert.equal(typeof glossaryJson.terms[0].candidate, 'boolean');

  const tedJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'exports/ted-excerpt-parallel.json'), 'utf8'));
  assert.equal(tedJson.segments.length, TED_SCENARIO.sentences.length);
  assert.ok(tedJson.segments.every((s) => s.zh && s.en));
  assert.ok(tedJson.segments.filter((s) => s.termTags.length > 0).length >= 14);
  assert.equal(tedJson.segments.reduce((n, s) => n + s.termTags.length, 0), tedTimeline.hits.length);

  const hkJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'exports/hk-ai-education-forum-parallel.json'), 'utf8'));
  assert.equal(hkJson.segments.length, HK_SCENARIO.sentences.length);
  assert.equal(hkJson.scenario.region, 'hk');
  assert.equal(hkJson.scenario.sourceUrl, HK_SCENARIO.sourceUrl);
  assert.ok(hkJson.segments.every((s) => s.zh && s.en));
  assert.ok(hkJson.segments.filter((s) => s.termTags.length > 0).length >= 9);
  assert.equal(hkJson.segments.reduce((n, s) => n + s.termTags.length, 0), hkTimeline.hits.length);

  for (const name of ['ted-excerpt-parallel.csv', 'hk-ai-education-forum-parallel.csv']) {
    const csv = fs.readFileSync(path.join(ROOT, 'exports', name), 'utf8');
    assert.ok(csv.startsWith('﻿'));
    assert.ok(csv.includes('term_tags_en') && csv.includes('zh_reference'));
  }
  assert.equal(fs.existsSync(path.join(ROOT, 'exports/hk-simulation-parallel.csv')), false, 'old simulated export should be removed');
  assert.equal(fs.existsSync(path.join(ROOT, 'exports/hk-simulation-parallel.json')), false, 'old simulated export should be removed');

  // 统一转写 Schema（Who / When / What）与热词导出
  const expectedHotwords = buildHotwords(GLOSSARY);
  const hotwordsTxt = fs.readFileSync(path.join(ROOT, 'exports/hotwords.txt'), 'utf8');
  assert.equal(hotwordsTxt, hotwordsText(expectedHotwords));
  assert.equal(hotwordsTxt.trim().split('\n').length, expectedHotwords.length);
  const hotwordsJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'exports/hotwords.json'), 'utf8'));
  assert.equal(hotwordsJson.stats.terms, GLOSSARY.length);
  assert.equal(hotwordsJson.entries.length, expectedHotwords.length);
  assert.ok(hotwordsJson.entries.some((e) => e.hotword === 'AIRDI' && e.term_id === 'hong-kong-ai-rd-institute' && e.kind === 'abbr'));
  assert.ok(hotwordsJson.note.includes('尚未接入真实 ASR'));

  const glossaryById = new Map(GLOSSARY.map((t) => [t.id, t]));
  const schemaJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'exports/transcript-schema.json'), 'utf8'));
  assert.equal(schemaJson.schema, SCHEMA_ID);
  assert.equal(schemaJson.prompt_latency_ms, 300);
  assert.deepEqual(schemaJson.scenarios[TED_SCENARIO.id], buildTranscriptSchema(TED_SCENARIO, tedTimeline, glossaryById));
  assert.deepEqual(schemaJson.scenarios[HK_SCENARIO.id], buildTranscriptSchema(HK_SCENARIO, hkTimeline, glossaryById));
  assert.equal(schemaJson.scenarios[HK_SCENARIO.id].segments.length, HK_SCENARIO.sentences.length);
  assert.equal(schemaJson.scenarios[HK_SCENARIO.id].participants[0].name, '李家超（John Lee）');
  const hkSeg2 = schemaJson.scenarios[HK_SCENARIO.id].segments[1];
  assert.equal(hkSeg2.speaker, '李家超（John Lee）');
  assert.ok(Number.isInteger(hkSeg2.start_ms) && Number.isInteger(hkSeg2.end_ms));
  assert.equal(hkSeg2.terms[0].term_id, 'hong-kong-ai-rd-institute');
  assert.equal(hkSeg2.terms[0].prompt_latency_ms, 300);
  assert.equal(hkSeg2.terms[0].context.kind, 'full-form');
});
