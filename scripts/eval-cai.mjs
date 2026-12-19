#!/usr/bin/env node
/**
 * CAI 评测脚本：把真实转写（麦克风导出的 mic-session JSON 或纯文本）与参考语料对比，
 * 计算 WER（词级编辑距离）与术语召回率 / 精确率 / 漏检 / 多检出，并汇总实测延迟。
 *
 *   node scripts/eval-cai.mjs --scenario ted-ai-education --hyp mic-session.json
 *   node scripts/eval-cai.mjs --ref docs/mic-test-sentences.txt --hyp mic-session.json --json result.json
 *   node scripts/eval-cai.mjs --scenario hk-ai-education-forum --hyp transcript.txt
 *
 * 用 --scenario 时参考文本取该场景的真实语料；用 --ref 时以指定文本文件（如麦克风朗读稿）作为参考。
 * 说明：麦克风导出的 first_result_ms 为点击「开始聆听」到浏览器返回首个识别结果的耗时
 * （含 Web Speech API 的 ASR 与网络延迟）；terms[].ui_latency_ms 只是术语命中到卡片渲染的界面耗时。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLOSSARY, GLOSSARY_BY_ID } from '../data/glossary.js';
import { SCENARIOS } from '../data/scenarios.js';
import { createMatcher } from '../src/core/matcher.js';
import { buildTimeline } from '../src/core/timeline.js';

/** 归一化为小写英文词序列（标点去掉、连字符拆词、保留词内撇号），用于 WER 计算。 */
export function normalizeWords(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[-‐-―−]/g, ' ')
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => w.replace(/^'+|'+$/g, ''))
    .filter(Boolean);
}

/** 词级 WER：返回错误总数、替换 / 删除 / 插入数、WER。 */
export function computeWer(refText, hypText) {
  const ref = normalizeWords(refText);
  const hyp = normalizeWords(hypText);
  const n = ref.length;
  const m = hyp.length;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = 0; i <= n; i += 1) dp[i][0] = i;
  for (let j = 0; j <= m; j += 1) dp[0][j] = j;
  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      const cost = ref[i - 1] === hyp[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  let i = n;
  let j = m;
  let substitutions = 0;
  let deletions = 0;
  let insertions = 0;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && ref[i - 1] === hyp[j - 1] && dp[i][j] === dp[i - 1][j - 1]) {
      i -= 1;
      j -= 1;
    } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      substitutions += 1;
      i -= 1;
      j -= 1;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      deletions += 1;
      i -= 1;
    } else {
      insertions += 1;
      j -= 1;
    }
  }
  const errors = substitutions + deletions + insertions;
  return {
    refWords: n,
    hypWords: m,
    errors,
    substitutions,
    deletions,
    insertions,
    wer: n > 0 ? errors / n : (m > 0 ? 1 : 0),
  };
}

/**
 * 术语召回率 / 精确率：以参考语料的全部命中术语为应提示集合，
 * 以同一 matcher 在待测转写文本中检出的术语为实际提示集合。
 * timeline 只需带 hits 数组（场景时间轴或 { hits: matcher.find(refText) } 皆可）。
 */
export function evaluateTerms(timeline, matcher, hypText) {
  const expectedIds = [...new Set(timeline.hits.map((h) => h.termId))];
  const expected = new Set(expectedIds);
  const detectedIds = [...new Set(matcher.find(hypText).map((m) => m.termId))];
  const detected = new Set(detectedIds);
  const hits = expectedIds.filter((id) => detected.has(id));
  const misses = expectedIds.filter((id) => !detected.has(id));
  const extras = detectedIds.filter((id) => !expected.has(id));
  const recall = expected.size ? hits.length / expected.size : 1;
  const precision = detected.size ? hits.length / detected.size : 1;
  const f1 = recall + precision > 0 ? (2 * recall * precision) / (recall + precision) : 0;
  return { expected: expectedIds, detected: detectedIds, hits, misses, extras, recall, precision, f1 };
}

/** 支持麦克风导出 JSON（termpilot.mic-session.v1）、普通 JSON（{text}）与纯文本。 */
export function extractHypothesis(input) {
  const empty = { text: '', source: 'text', firstResultMs: null, avgUiLatencyMs: null, finals: null, terms: null, userAgent: '' };
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (trimmed.startsWith('{')) {
      try {
        return extractHypothesis(JSON.parse(trimmed));
      } catch {
        /* 不是 JSON，按纯文本处理 */
      }
    }
    return { ...empty, text: trimmed };
  }
  if (input && typeof input === 'object') {
    const isMic = input.schema === 'termpilot.mic-session.v1' || Array.isArray(input.finals);
    if (isMic) {
      const finals = Array.isArray(input.finals) ? input.finals : [];
      const text = finals.map((f) => (typeof f === 'string' ? f : f?.text || '')).join(' ').trim();
      const terms = Array.isArray(input.terms) ? input.terms : [];
      const uiLatencies = terms
        .map((t) => t?.ui_latency_ms)
        .filter((v) => typeof v === 'number' && Number.isFinite(v));
      return {
        text,
        source: 'mic-session',
        firstResultMs: typeof input.first_result_ms === 'number' ? input.first_result_ms : null,
        avgUiLatencyMs: uiLatencies.length ? uiLatencies.reduce((a, b) => a + b, 0) / uiLatencies.length : null,
        finals: finals.length,
        terms: terms.length,
        userAgent: typeof input.user_agent === 'string' ? input.user_agent : '',
      };
    }
    if (typeof input.text === 'string') {
      return { ...empty, text: input.text, source: 'json-text' };
    }
  }
  return empty;
}

function pct(x) {
  return `${(x * 100).toFixed(1)}%`;
}

function main() {
  const args = process.argv.slice(2);
  const getArg = (flag, fallback = '') => {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
  };
  const scenarioId = getArg('--scenario', 'ted-ai-education');
  const refPath = getArg('--ref');
  const hypPath = getArg('--hyp');
  const jsonOut = getArg('--json');
  if (!hypPath || !fs.existsSync(hypPath)) {
    console.error('用法：node scripts/eval-cai.mjs [--scenario <id> | --ref <ref.txt>] --hyp <mic-session.json|transcript.txt> [--json result.json]');
    console.error(`可用场景：${SCENARIOS.map((s) => s.id).join('、')}（默认 ${scenarioId}）；或用 --ref 指定自定义参考文本`);
    process.exit(1);
  }
  const matcher = createMatcher(GLOSSARY);
  let scenario = null;
  let timeline = null;
  let refText = '';
  if (refPath) {
    if (!fs.existsSync(refPath)) {
      console.error(`找不到参考文本：${refPath}`);
      process.exit(1);
    }
    refText = fs
      .readFileSync(refPath, 'utf8')
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'))
      .join(' ');
  } else {
    scenario = SCENARIOS.find((s) => s.id === scenarioId);
    if (!scenario) {
      console.error(`找不到场景：${scenarioId}；可选：${SCENARIOS.map((s) => s.id).join('、')}`);
      process.exit(1);
    }
    timeline = buildTimeline(scenario, matcher);
    refText = timeline.sentences.map((s) => s.en).join(' ');
  }
  const raw = fs.readFileSync(hypPath, 'utf8');
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = raw;
  }
  const hyp = extractHypothesis(parsed);
  const wer = computeWer(refText, hyp.text);
  const terms = evaluateTerms(timeline || { hits: matcher.find(refText) }, matcher, hyp.text);

  console.log('TermPilot · CAI 评测');
  if (scenario) {
    console.log(`场景：${scenario.title}（${scenario.id}，${timeline.sentences.length} 句）`);
  } else {
    console.log(`参考文本：${refPath}（${normalizeWords(refText).length} 词）`);
  }
  console.log(`转写来源：${hyp.source}${hyp.finals != null ? ` · ${hyp.finals} 句最终结果` : ''}`);
  if (hyp.firstResultMs != null) {
    console.log(`首字结果到达：${hyp.firstResultMs} ms（点击开始聆听 → 浏览器返回首个识别结果，含浏览器 ASR 与网络延迟）`);
  }
  if (hyp.avgUiLatencyMs != null) {
    console.log(`平均界面响应：${hyp.avgUiLatencyMs.toFixed(1)} ms（术语命中 → 卡片渲染；不含 ASR 延迟）`);
  }
  console.log(`WER：${pct(wer.wer)}（错 ${wer.errors} 词 / 参考 ${wer.refWords} 词，识别 ${wer.hypWords} 词；替换 ${wer.substitutions} · 删除 ${wer.deletions} · 插入 ${wer.insertions}）`);
  console.log(`术语召回率：${pct(terms.recall)}（${terms.hits.length}/${terms.expected.length}）· 精确率：${pct(terms.precision)}（${terms.hits.length}/${terms.detected.length}）`);
  if (terms.misses.length) {
    console.log(`漏检术语：${terms.misses.map((id) => `${id}（${GLOSSARY_BY_ID.get(id)?.en || ''}）`).join('、')}`);
  }
  if (terms.extras.length) {
    console.log(`参考中未出现的检出术语：${terms.extras.map((id) => `${id}（${GLOSSARY_BY_ID.get(id)?.en || ''}）`).join('、')}`);
  }

  const result = {
    schema: 'termpilot.cai-eval.v1',
    scenario: scenario ? scenario.id : null,
    ref_source: scenario ? 'scenario' : 'file',
    source: hyp.source,
    first_result_ms: hyp.firstResultMs,
    avg_ui_latency_ms: hyp.avgUiLatencyMs,
    wer,
    terms,
    ref_text: refText,
    hyp_text: hyp.text,
  };
  if (jsonOut) {
    fs.writeFileSync(jsonOut, JSON.stringify(result, null, 2) + '\n');
    console.log(`\n已写入 ${jsonOut}`);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
