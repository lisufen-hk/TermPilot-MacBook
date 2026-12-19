#!/usr/bin/env node
/**
 * 统计演示语料词频、生成 data/glossary-stats.js，并导出术语库与句级平行语料。
 *
 *   node scripts/build-exports.mjs          写入全部导出文件
 *   node scripts/build-exports.mjs --check  只校验导出文件是否为最新，并打印统计
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLOSSARY_RAW, DOMAINS, mergeGlossary, CANDIDATE_SOURCE } from '../data/glossary.js';
import { TED_SCENARIO, HK_SCENARIO } from '../data/scenarios.js';
import { TED_FULL_TRANSCRIPT } from '../data/ted-full-talk.js';
import { createMatcher } from '../src/core/matcher.js';
import { buildTimeline } from '../src/core/timeline.js';
import { buildHotwords, hotwordStats, hotwordsText } from '../src/core/hotwords.js';
import { buildTranscriptSchema, SCHEMA_ID, PROMPT_LATENCY_MS } from '../src/core/schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CHECK = process.argv.includes('--check');

const matcher = createMatcher(GLOSSARY_RAW);

const tedTimeline = buildTimeline(TED_SCENARIO, matcher);
const hkTimeline = buildTimeline(HK_SCENARIO, matcher);

const tedCounts = matcher.count(TED_FULL_TRANSCRIPT);
const hkText = HK_SCENARIO.sentences.map((s) => s.en).join(' ');
const hkCounts = matcher.count(hkText);

const clipTermIds = new Set(tedTimeline.hits.map((h) => h.termId));
const clipHitCount = tedTimeline.hits.length;
const hkTermIds = new Set(hkTimeline.hits.map((h) => h.termId));

const stats = {};
for (const term of GLOSSARY_RAW) {
  const freqTed = tedCounts[term.id] || 0;
  const freqHk = hkCounts[term.id] || 0;
  const freq = freqTed + freqHk;
  stats[term.id] = {
    freq,
    freqTed,
    freqHk,
    inClip: clipTermIds.has(term.id),
    inHkExcerpt: hkTermIds.has(term.id),
    attested: freq > 0,
    candidate: freq === 0,
  };
}

const glossary = mergeGlossary(stats);

// ---------- 渲染各导出文件 ----------
function csvCell(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(headers, rows) {
  const lines = [headers.map((h) => csvCell(h.key)).join(',')];
  for (const row of rows) lines.push(headers.map((h) => csvCell(h.get(row))).join(','));
  return '﻿' + lines.join('\r\n') + '\r\n';
}

function tagsFor(sentenceTimeline, glossaryById) {
  return sentenceTimeline.hits.map((h) => {
    const t = glossaryById.get(h.termId);
    return {
      termId: h.termId,
      en: t.en,
      zhMandarin: t.zhMandarin,
      zhCantonese: t.zhCantonese,
      time: Number(h.time.toFixed(2)),
    };
  });
}

const glossaryById = new Map(glossary.map((t) => [t.id, t]));

function parallelJson(scenario, timeline) {
  return {
    schemaVersion: 1,
    scenario: {
      id: scenario.id,
      kind: scenario.kind,
      region: scenario.region || null,
      title: scenario.title,
      titleEn: scenario.titleEn,
      speaker: scenario.speaker,
      sourceUrl: scenario.sourceUrl,
      license: scenario.license,
      notice: scenario.notice,
      duration: scenario.duration,
      language: scenario.language,
    },
    segments: timeline.sentences.map((s) => ({
      id: s.id,
      start: s.start,
      end: s.end,
      startMs: Math.round(s.start * 1000),
      endMs: Math.round(s.end * 1000),
      speaker: s.speaker,
      speakerRole: s.speakerRole,
      en: s.en,
      zh: s.zh,
      difficulty: s.difficulty,
      termTags: tagsFor(s, glossaryById),
    })),
  };
}

function parallelCsv(scenario, timeline) {
  return toCsv(
    [
      { key: 'segment_id', get: (r) => r.id },
      { key: 'start_sec', get: (r) => r.start.toFixed(2) },
      { key: 'end_sec', get: (r) => r.end.toFixed(2) },
      { key: 'speaker', get: (r) => r.speaker },
      { key: 'speaker_role', get: (r) => r.speakerRole },
      { key: 'en', get: (r) => r.en },
      { key: 'zh_reference', get: (r) => r.zh },
      { key: 'term_tags_en', get: (r) => r.hits.map((h) => glossaryById.get(h.termId).en).join('; ') },
      { key: 'term_ids', get: (r) => r.hits.map((h) => h.termId).join('; ') },
      { key: 'difficulty_1to5', get: (r) => r.difficulty },
    ],
    timeline.sentences,
  );
}

const statsFile =
  '// 自动生成文件，请勿手改。运行 `npm run build:exports` 重新统计。\n' +
  'export const GLOSSARY_STATS = ' +
  JSON.stringify(stats, null, 2) +
  ';\n\n' +
  'export const CORPUS_STATS = ' +
  JSON.stringify(
    {
      glossaryCount: glossary.length,
      attestedCount: glossary.filter((t) => t.attested).length,
      candidateCount: glossary.filter((t) => t.candidate).length,
      ted: {
        sentences: tedTimeline.sentences.length,
        duration: tedTimeline.duration,
        hits: clipHitCount,
        uniqueTerms: clipTermIds.size,
      },
      hk: {
        sentences: hkTimeline.sentences.length,
        duration: hkTimeline.duration,
        hits: hkTimeline.hits.length,
        uniqueTerms: hkTermIds.size,
      },
    },
    null,
    2,
  ) +
  ';\n';

const glossaryJson =
  JSON.stringify(
    {
      schemaVersion: 1,
      title: 'TermPilot 演示术语库：AI × 教育 × 香港本地场景',
      notice: '演示级整理，译名与定义待领域专家及粤语母语审校复核；不得视为权威译名。',
      domains: DOMAINS,
      fields: {
        id: '稳定标识符（kebab-case）',
        domain: '领域',
        en: '英文术语',
        abbr: '缩写（无则空字符串）',
        variants: '英文变体、复数或缩写形式',
        zhMandarin: '普通话（简体中文）译名',
        zhCantonese: '粤语（香港繁体书面语）译名',
        yueNote: '粤语口语用法说明（可选）',
        definition: '中文定义',
        exampleEn: '英文例句',
        exampleZh: '例句中文翻译',
        source: '演示语料来源',
        freq: '演示语料词频（TED 全篇 + 香港政府演讲节选）；候选扩展词条为 0',
        freqTed: 'TED 全篇演讲词频',
        freqHk: '香港政府演讲节选词频',
        inClip: '是否出现在 TED 2 分 10 秒节选片段',
        inHkExcerpt: '是否出现在香港政府演讲 1 分 53 秒节选',
        inExcerpt: '是否出现在任一演示音频节选（inClip || inHkExcerpt）',
        attested: '是否有演示语料实证词频（freq > 0）',
        candidate: '是否为候选扩展词条（freq = 0，待真实语料验证）',
        difficulty: '术语难度 1–5（5 最难）',
      },
      terms: glossary,
    },
    null,
    2,
  ) + '\n';

const glossaryCsv = toCsv(
  [
    { key: 'id', get: (t) => t.id },
    { key: 'domain', get: (t) => t.domain },
    { key: 'en', get: (t) => t.en },
    { key: 'abbr', get: (t) => t.abbr },
    { key: 'variants', get: (t) => t.variants.join('; ') },
    { key: 'zh_mandarin', get: (t) => t.zhMandarin },
    { key: 'zh_cantonese_hk', get: (t) => t.zhCantonese },
    { key: 'yue_note', get: (t) => t.yueNote || '' },
    { key: 'definition', get: (t) => t.definition },
    { key: 'example_en', get: (t) => t.exampleEn },
    { key: 'example_zh', get: (t) => t.exampleZh },
    { key: 'source', get: (t) => t.source },
    { key: 'freq', get: (t) => t.freq },
    { key: 'freq_ted', get: (t) => t.freqTed },
    { key: 'freq_hk', get: (t) => t.freqHk },
    { key: 'in_clip', get: (t) => (t.inClip ? 'true' : 'false') },
    { key: 'in_hk_excerpt', get: (t) => (t.inHkExcerpt ? 'true' : 'false') },
    { key: 'in_excerpt', get: (t) => (t.inExcerpt ? 'true' : 'false') },
    { key: 'attested', get: (t) => (t.attested ? 'true' : 'false') },
    { key: 'candidate', get: (t) => (t.candidate ? 'true' : 'false') },
    { key: 'difficulty_1to5', get: (t) => t.difficulty },
  ],
  glossary,
);

const hotwords = buildHotwords(glossary);
const hotwordMeta = hotwordStats(hotwords);
const hotwordsJson =
  JSON.stringify(
    {
      schemaVersion: 1,
      source: 'data/glossary.js',
      note: '热词列表由 76 条术语的英文全称、缩写与变体展开，用于 ASR hotwords / Whisper initial_prompt 注入。热词只影响识别偏置，不替代术语抽取、翻译与难度判断；当前原型尚未接入真实 ASR，模拟匹配复用同一套别名。',
      stats: hotwordMeta,
      entries: hotwords,
    },
    null,
    2,
  ) + '\n';

const transcriptSchemaJson =
  JSON.stringify(
    {
      schema: SCHEMA_ID,
      generatedBy: 'scripts/build-exports.mjs',
      prompt_latency_ms: PROMPT_LATENCY_MS,
      scenarios: {
        [TED_SCENARIO.id]: buildTranscriptSchema(TED_SCENARIO, tedTimeline, glossaryById),
        [HK_SCENARIO.id]: buildTranscriptSchema(HK_SCENARIO, hkTimeline, glossaryById),
      },
    },
    null,
    2,
  ) + '\n';

const files = {
  'data/glossary-stats.js': statsFile,
  'exports/glossary.json': glossaryJson,
  'exports/glossary.csv': glossaryCsv,
  'exports/ted-excerpt-parallel.csv': parallelCsv(TED_SCENARIO, tedTimeline),
  'exports/hk-ai-education-forum-parallel.csv': parallelCsv(HK_SCENARIO, hkTimeline),
  'exports/ted-excerpt-parallel.json': JSON.stringify(parallelJson(TED_SCENARIO, tedTimeline), null, 2) + '\n',
  'exports/hk-ai-education-forum-parallel.json': JSON.stringify(parallelJson(HK_SCENARIO, hkTimeline), null, 2) + '\n',
  'exports/transcript-schema.json': transcriptSchemaJson,
  'exports/hotwords.json': hotwordsJson,
  'exports/hotwords.txt': hotwordsText(hotwords),
};

let stale = [];
for (const [rel, content] of Object.entries(files)) {
  const abs = path.join(ROOT, rel);
  if (CHECK) {
    const current = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
    if (current !== content) stale.push(rel);
  } else {
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
}

const attestedTerms = glossary.filter((t) => t.attested);
const candidateTerms = glossary.filter((t) => t.candidate);
const missingExamples = glossary.filter((t) => !t.exampleEn || !t.exampleZh).map((t) => t.id);
const sourceMismatch = glossary.filter((t) => (t.candidate ? t.source !== CANDIDATE_SOURCE : t.source === CANDIDATE_SOURCE)).map((t) => t.id);
if (sourceMismatch.length) {
  console.error(`术语 source 与语料实证状态不一致：${sourceMismatch.join(', ')}`);
  process.exit(1);
}

console.log('TermPilot 内容统计');
console.log(`- 术语总数：${glossary.length}（目标 40–100）＝ 有语料实证 ${attestedTerms.length} + 候选扩展 ${candidateTerms.length}`);
console.log(`- TED 片段：${tedTimeline.sentences.length} 句 / ${TED_SCENARIO.duration} 秒；命中 ${clipHitCount} 次，覆盖 ${clipTermIds.size} 个不同术语`);
console.log(`- 香港政府演讲节选：${hkTimeline.sentences.length} 句 / ${HK_SCENARIO.duration} 秒；命中 ${hkTimeline.hits.length} 次，覆盖 ${hkTermIds.size} 个不同术语`);
console.log(`- 全篇 TED 逐字稿：${TED_FULL_TRANSCRIPT.split(/\s+/).length} 词`);
console.log(`- 热词列表：${hotwordMeta.terms} 条术语 → ${hotwordMeta.hotwords} 个热词（缩写 ${hotwordMeta.withAbbr}、多词 ${hotwordMeta.multiWord}）；导出 exports/hotwords.txt / hotwords.json`);
console.log(`- 统一转写 Schema：${SCHEMA_ID}（${PROMPT_LATENCY_MS} ms 提示延迟）；导出 exports/transcript-schema.json`);
console.log(`- 候选扩展词条（freq = 0，未出现在演示音频）：${candidateTerms.length ? candidateTerms.map((t) => t.id).join(', ') : '无'}`);
if (missingExamples.length) console.log(`- 缺少例句的术语：${missingExamples.join(', ')}`);

if (CHECK) {
  if (stale.length) {
    console.error('\n以下导出文件不是最新，请运行 `npm run build:exports`：');
    for (const f of stale) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log('\n所有导出文件均为最新。');
}
