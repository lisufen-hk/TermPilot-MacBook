/**
 * 可选的大模型风格改写上游（供 scripts/serve.mjs 的 /api/rewrite 调用）。
 * 支持两类接口：
 *   - openai：OpenAI 兼容 /chat/completions（DeepSeek、OpenAI、硅基流动等）
 *   - anthropic：Anthropic Messages /v1/messages（含 DeepSeek Anthropic 兼容端点）
 * 配置来源：环境变量 TERMPILOT_LLM_* 或项目目录外的 ~/.termpilot-llm.json。
 * 密钥只在服务端读取并用于请求上游，不会返回给浏览器，也不会写入项目文件。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { STYLE_PRESETS } from '../src/core/personalization.js';

const DEFAULT_BASE_URL = 'https://api.deepseek.com';
const DEFAULT_MODEL = 'deepseek-chat';

const LANGUAGE_NAMES = {
  en: 'English',
  'zh-CN': 'Simplified Chinese (zh-CN)',
  'zh-TW': 'Traditional Chinese (zh-TW)',
};

function clean(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeProtocol(value) {
  const raw = String(value || '').trim().toLowerCase();
  return raw === 'anthropic' || raw === 'claude' ? 'anthropic' : 'openai';
}

/**
 * 读取大模型配置。环境变量优先于本地配置文件。
 * @param {Record<string,string|undefined>} [env]
 * @param {string} [configPath] 默认 $TERMPILOT_LLM_CONFIG 或 ~/.termpilot-llm.json
 */
export function loadLlmConfig(
  env = process.env,
  configPath = env.TERMPILOT_LLM_CONFIG || path.join(os.homedir(), '.termpilot-llm.json'),
) {
  let file = {};
  if (configPath) {
    try {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (parsed && typeof parsed === 'object') file = parsed;
    } catch {
      /* 没有本地配置文件时使用环境变量 / 默认值 */
    }
  }
  const pick = (...values) => values.find((v) => typeof v === 'string' && v.trim()) || '';
  const apiKey = pick(env.TERMPILOT_LLM_API_KEY, file.apiKey).trim();
  const baseUrl = (pick(env.TERMPILOT_LLM_BASE_URL, file.baseUrl) || DEFAULT_BASE_URL).trim();
  const model = (pick(env.TERMPILOT_LLM_MODEL, file.model) || DEFAULT_MODEL).trim();
  const protocol = normalizeProtocol(pick(env.TERMPILOT_LLM_PROTOCOL, file.protocol));
  return { configured: Boolean(apiKey), apiKey, baseUrl, model, protocol };
}

/** 可安全返回浏览器的状态（不包含 apiKey）。 */
export function publicLlmStatus(config) {
  return {
    configured: Boolean(config && config.configured),
    model: config?.model || DEFAULT_MODEL,
    protocol: config?.protocol || 'openai',
    baseUrl: config?.baseUrl || DEFAULT_BASE_URL,
  };
}

export function resolveEndpoint(config) {
  const protocol = normalizeProtocol(config?.protocol);
  const rawBase = String(config?.baseUrl || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  const base = rawBase || DEFAULT_BASE_URL;
  if (protocol === 'anthropic') {
    if (/\/v1\/messages$/i.test(base)) return base;
    if (/\/v1$/i.test(base)) return `${base}/messages`;
    return `${base}/v1/messages`;
  }
  if (/\/chat\/completions$/i.test(base)) return base;
  if (/\/v\d+$/i.test(base)) return `${base}/chat/completions`;
  let host = '';
  try {
    host = new URL(base).hostname;
  } catch {
    host = '';
  }
  if (host.endsWith('deepseek.com')) return `${base}/chat/completions`;
  return `${base}/v1/chat/completions`;
}

function adaptationInstructions(speaker) {
  if (!speaker || typeof speaker !== 'object') return [];
  const out = [];
  if (speaker.rate_label === 'fast') {
    out.push('The speaker is fast-paced: keep the translation concise and tight; prefer shorter clauses and standard abbreviations when natural.');
  } else if (speaker.rate_label === 'slow') {
    out.push('The speaker is measured (slow pace): produce a complete, polished translation and preserve nuance and detail.');
  }
  if (speaker.expression === 'formal') {
    out.push('The speaker uses formal expression: keep a formal register consistent with the chosen occasion style.');
  } else if (speaker.expression === 'colloquial') {
    out.push('The speaker uses colloquial expression: keep natural spoken phrasing unless the chosen occasion style is academic or business; do not over-formalize.');
  }
  if (speaker.long_sentence) {
    out.push('The source sentences are long: split them into clear, readable clauses.');
  }
  if (out.length) {
    out.push('Apply these tweaks within the chosen occasion style; never replace the chosen style with another one.');
  }
  return out;
}

/**
 * 组装大模型消息（system + user）。
 */
export function buildRewriteMessages(payload = {}) {
  const text = clean(payload.text);
  if (!text) throw new Error('Empty text');
  const baseTranslation = clean(payload.base_translation).slice(0, 1500);
  const sourceLang = LANGUAGE_NAMES[payload.source_lang] || payload.source_lang || 'the source language';
  const targetLang = LANGUAGE_NAMES[payload.target_lang] || payload.target_lang || 'the target language';
  const style = STYLE_PRESETS[payload.style] || STYLE_PRESETS.neutral;
  const custom = clean(payload.custom_instruction).slice(0, 400);
  const system = [
    'You are TermPilot\'s style-aware interpretation assistant.',
    'Rewrite or translate the given sentence into the target language with the requested occasion style and personal preferences.',
    'Return ONLY the final translated text — no explanations, notes, labels, markdown fences or quotation marks.',
    'Preserve the full meaning, facts, numbers, names and terminology. Never invent information.',
    'If the base translation is already accurate, refine it for style and fluency instead of dropping content.',
  ].join(' ');

  const lines = [];
  lines.push('[Task]');
  lines.push(`Translate and rewrite the source sentence into ${targetLang}.`);
  lines.push(`Source language: ${sourceLang}`);
  lines.push(`Target language: ${targetLang}`);
  lines.push(`Occasion style: ${style.id} — ${style.prompt}`);
  if (custom) lines.push(`Personal preference (highest priority after faithfulness): ${custom}`);
  lines.push('');
  lines.push('[Source text]');
  lines.push(text.slice(0, 1500));
  lines.push('');
  lines.push('[Base translation (reference; polish or replace it)]');
  lines.push(baseTranslation || '(none)');

  const terms = Array.isArray(payload.corpus?.terms) ? payload.corpus.terms.slice(0, 20) : [];
  if (terms.length) {
    lines.push('');
    lines.push('[Preferred terminology from the user\'s personal corpus]');
    lines.push('Use these preferred renderings whenever the concept appears. The pair may be in either order; apply the side that matches the target language.');
    for (const term of terms) {
      const a = clean(term.source).slice(0, 100);
      const b = clean(term.target).slice(0, 100);
      if (a && b) lines.push(`- ${a} → ${b}`);
    }
  }

  const pairs = Array.isArray(payload.corpus?.pairs) ? payload.corpus.pairs.slice(0, 4) : [];
  if (pairs.length) {
    lines.push('');
    lines.push('[Personal parallel examples (imitate tone and terminology only; do not copy their content)]');
    for (const pair of pairs) {
      const a = clean(pair.source).slice(0, 220);
      const b = clean(pair.target).slice(0, 220);
      if (a && b) lines.push(`- source: ${a}\n  target: ${b}`);
    }
  }

  const sample = clean(payload.corpus?.style_text_sample).slice(0, 500);
  if (sample) {
    lines.push('');
    lines.push('[Style sample from the user\'s corpus]');
    lines.push(sample);
  }

  const speaker = payload.speaker;
  if (speaker && typeof speaker === 'object') {
    const units = speaker.language === 'zh-CN' ? 'chars/min' : 'words/min';
    const adaptations = adaptationInstructions(speaker);
    if (speaker.rate_per_min != null || adaptations.length) {
      lines.push('');
      lines.push('[Speaker profile — use only to tune concision and register; never mention it in the output]');
      if (speaker.rate_per_min != null) lines.push(`- estimated speaking rate: ${speaker.rate_per_min} ${units} (${speaker.rate_label || 'unknown'})`);
      if (speaker.expression) lines.push(`- expression: ${speaker.expression}`);
      if (speaker.avg_sentence_length) lines.push(`- average sentence length: ${speaker.avg_sentence_length}`);
      for (const item of adaptations) lines.push(`- ${item}`);
    }
  }

  lines.push('');
  lines.push(`Output: only the final ${targetLang} translation of the source text.`);
  return { system, user: lines.join('\n') };
}

function cleanOutput(raw) {
  let text = String(raw ?? '').trim();
  text = text.replace(/^```[a-zA-Z]*\s*\n?/, '').replace(/\n?```$/, '');
  return text.replace(/\s+/g, ' ').trim();
}

async function fetchWithTimeout(fetchImpl, url, options, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 调用大模型改写一句译文。
 * @returns {Promise<{translation:string, provider:string, model:string}>}
 */
export async function callLlmRewrite(payload, config, { fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  if (!config || !config.configured || !config.apiKey) {
    const err = new Error('LLM_NOT_CONFIGURED');
    err.code = 'LLM_NOT_CONFIGURED';
    throw err;
  }
  const { system, user } = buildRewriteMessages(payload);
  const endpoint = resolveEndpoint(config);
  const protocol = normalizeProtocol(config.protocol);
  const headers = { 'Content-Type': 'application/json' };
  let body;
  if (protocol === 'anthropic') {
    headers['x-api-key'] = config.apiKey;
    headers['anthropic-version'] = '2023-06-01';
    body = {
      model: config.model,
      max_tokens: 600,
      temperature: 0.2,
      system,
      messages: [{ role: 'user', content: user }],
    };
  } else {
    headers.Authorization = `Bearer ${config.apiKey}`;
    body = {
      model: config.model,
      temperature: 0.2,
      max_tokens: 600,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    };
  }
  const res = await fetchWithTimeout(
    fetchImpl,
    endpoint,
    { method: 'POST', headers, body: JSON.stringify(body) },
    timeoutMs,
  );
  if (!res.ok) {
    let detail = '';
    try {
      detail = String(await res.text()).slice(0, 240);
    } catch {
      /* 忽略读取错误体的失败 */
    }
    throw new Error(`LLM_HTTP_${res.status}${detail ? `: ${detail}` : ''}`);
  }
  const data = await res.json();
  let raw = '';
  if (protocol === 'anthropic') {
    raw = Array.isArray(data?.content)
      ? data.content.filter((item) => item && item.type === 'text').map((item) => item.text || '').join('')
      : '';
  } else {
    const message = data?.choices?.[0]?.message;
    if (typeof message?.content === 'string') raw = message.content;
    else if (Array.isArray(message?.content)) raw = message.content.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('');
  }
  const translation = cleanOutput(raw);
  if (!translation) throw new Error('LLM empty response');
  return { translation, provider: `llm:${protocol}`, model: config.model };
}
