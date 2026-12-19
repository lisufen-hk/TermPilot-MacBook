import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  loadLlmConfig,
  publicLlmStatus,
  resolveEndpoint,
  buildRewriteMessages,
  callLlmRewrite,
} from '../scripts/llm-rewrite.mjs';

const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

const samplePayload = {
  source_lang: 'en',
  target_lang: 'zh-CN',
  text: 'The speaker says generative AI needs a guardrail.',
  base_translation: '演讲者说生成式人工智能需要护栏。',
  style: 'business',
  custom_instruction: '多用主动语态，保留英文缩写',
  corpus: {
    terms: [{ source: 'generative AI', target: '生成式 AI' }],
    pairs: [{ source: 'Generative AI needs a guardrail.', target: '生成式 AI 需要护栏。' }],
    style_text_sample: 'We should align stakeholders and deliver clear outcomes.',
    counts: { files: 1, terms: 1, pairs: 1, textLines: 1 },
  },
  speaker: {
    language: 'en',
    samples: 2,
    rate_per_min: 185,
    rate_label: 'fast',
    expression: 'formal',
    avg_sentence_length: 14,
    fillers: 0,
    long_sentence: false,
  },
};

test('loadLlmConfig reports unconfigured without a key and reads env / local config file', () => {
  const missingPath = path.join(os.tmpdir(), `termpilot-llm-missing-${Date.now()}.json`);
  const off = loadLlmConfig({}, missingPath);
  assert.equal(off.configured, false);
  assert.equal(off.protocol, 'openai');
  assert.deepEqual(publicLlmStatus(off), { configured: false, model: 'deepseek-chat', protocol: 'openai', baseUrl: 'https://api.deepseek.com' });

  const envOn = loadLlmConfig({
    TERMPILOT_LLM_API_KEY: 'sk-test',
    TERMPILOT_LLM_BASE_URL: 'https://example.test/v1',
    TERMPILOT_LLM_MODEL: 'test-model',
    TERMPILOT_LLM_PROTOCOL: 'anthropic',
  }, missingPath);
  assert.equal(envOn.configured, true);
  assert.equal(envOn.apiKey, 'sk-test');
  assert.equal(envOn.baseUrl, 'https://example.test/v1');
  assert.equal(envOn.model, 'test-model');
  assert.equal(envOn.protocol, 'anthropic');
  assert.ok(!('apiKey' in publicLlmStatus(envOn)), 'public status must not expose the key');

  const file = path.join(os.tmpdir(), `termpilot-llm-${process.pid}.json`);
  fs.writeFileSync(file, JSON.stringify({ apiKey: 'sk-file', baseUrl: 'https://file.test', model: 'file-model', protocol: 'openai' }));
  try {
    const fromFile = loadLlmConfig({}, file);
    assert.equal(fromFile.apiKey, 'sk-file');
    assert.equal(fromFile.baseUrl, 'https://file.test');
    assert.equal(fromFile.model, 'file-model');
    const overridden = loadLlmConfig({ TERMPILOT_LLM_MODEL: 'env-model' }, file);
    assert.equal(overridden.model, 'env-model');
    assert.equal(overridden.apiKey, 'sk-file');
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test('resolveEndpoint builds OpenAI-compatible and Anthropic URLs', () => {
  assert.equal(resolveEndpoint({ protocol: 'openai', baseUrl: 'https://api.deepseek.com' }), 'https://api.deepseek.com/chat/completions');
  assert.equal(resolveEndpoint({ protocol: 'openai', baseUrl: 'https://api.openai.com/v1' }), 'https://api.openai.com/v1/chat/completions');
  assert.equal(resolveEndpoint({ protocol: 'openai', baseUrl: 'https://api.openai.com/v1/chat/completions' }), 'https://api.openai.com/v1/chat/completions');
  assert.equal(resolveEndpoint({ protocol: 'openai', baseUrl: 'https://example.test' }), 'https://example.test/v1/chat/completions');
  assert.equal(resolveEndpoint({ protocol: 'anthropic', baseUrl: 'https://api.deepseek.com/anthropic' }), 'https://api.deepseek.com/anthropic/v1/messages');
  assert.equal(resolveEndpoint({ protocol: 'anthropic', baseUrl: 'https://api.anthropic.com/v1' }), 'https://api.anthropic.com/v1/messages');
  assert.equal(resolveEndpoint({ protocol: 'anthropic', baseUrl: 'https://api.anthropic.com/v1/messages' }), 'https://api.anthropic.com/v1/messages');
});

test('buildRewriteMessages includes style, corpus, preference and speaker adaptation', () => {
  const { system, user } = buildRewriteMessages(samplePayload);
  assert.ok(system.includes('Return ONLY') && system.includes('Never invent'));
  assert.ok(user.includes('The speaker says generative AI needs a guardrail.'));
  assert.ok(user.includes('演讲者说生成式人工智能需要护栏。'));
  assert.ok(user.includes('business') && user.includes('Business register'));
  assert.ok(user.includes('多用主动语态，保留英文缩写'));
  assert.ok(user.includes('generative AI') && user.includes('生成式 AI'));
  assert.ok(user.includes('Generative AI needs a guardrail.'));
  assert.ok(user.includes('We should align stakeholders'));
  assert.ok(user.includes('185 words/min') || user.includes('185'));
  assert.ok(user.includes('fast-paced'));
  assert.ok(user.includes('formal register'));
  assert.ok(user.includes('Simplified Chinese'));

  const toEnglish = buildRewriteMessages({
    ...samplePayload,
    source_lang: 'zh-CN',
    target_lang: 'en',
    text: '人工智能正在改变医疗保健行业。',
    base_translation: 'Artificial intelligence is transforming healthcare.',
    speaker: { ...samplePayload.speaker, rate_label: 'slow', expression: 'colloquial', language: 'zh-CN' },
  });
  assert.ok(toEnglish.user.includes('English'));
  assert.ok(toEnglish.user.includes('measured') || toEnglish.user.includes('slow'));
  assert.ok(toEnglish.user.includes('colloquial'));

  assert.throws(() => buildRewriteMessages({ ...samplePayload, text: '   ' }), /Empty text/);
});

test('callLlmRewrite supports OpenAI-compatible providers and sanitizes output', async () => {
  const calls = [];
  const fakeFetch = async (url, options) => {
    calls.push({ url, options });
    return jsonResponse({
      choices: [{ message: { content: '```text\n生成式 AI 需要护栏。\n```' } }],
      model: 'deepseek-chat',
    });
  };
  const config = { configured: true, apiKey: 'sk-test', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat', protocol: 'openai' };
  const out = await callLlmRewrite(samplePayload, config, { fetchImpl: fakeFetch });
  assert.deepEqual(out, { translation: '生成式 AI 需要护栏。', provider: 'llm:openai', model: 'deepseek-chat' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.deepseek.com/chat/completions');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer sk-test');
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.model, 'deepseek-chat');
  assert.equal(body.messages.length, 2);
  assert.equal(body.messages[0].role, 'system');
  assert.ok(body.messages[1].content.includes('Occasion style: business'));
  assert.ok(body.messages[1].content.includes('演讲者说生成式人工智能需要护栏。'));
});

test('callLlmRewrite supports Anthropic-compatible endpoints and reports errors', async () => {
  const calls = [];
  const fakeFetch = async (url, options) => {
    calls.push({ url, options });
    return jsonResponse({ content: [{ type: 'text', text: '  AI is transforming healthcare.  ' }] });
  };
  const config = {
    configured: true,
    apiKey: 'sk-ant-test',
    baseUrl: 'https://api.deepseek.com/anthropic',
    model: 'deepseek-chat',
    protocol: 'anthropic',
  };
  const out = await callLlmRewrite(samplePayload, config, { fetchImpl: fakeFetch });
  assert.deepEqual(out, { translation: 'AI is transforming healthcare.', provider: 'llm:anthropic', model: 'deepseek-chat' });
  assert.equal(calls[0].url, 'https://api.deepseek.com/anthropic/v1/messages');
  assert.equal(calls[0].options.headers['x-api-key'], 'sk-ant-test');
  assert.equal(calls[0].options.headers['anthropic-version'], '2023-06-01');
  const body = JSON.parse(calls[0].options.body);
  assert.ok(body.system && Array.isArray(body.messages));

  await assert.rejects(
    () => callLlmRewrite(samplePayload, { configured: false, apiKey: '', protocol: 'openai', baseUrl: '', model: '' }, { fetchImpl: fakeFetch }),
    (err) => err.code === 'LLM_NOT_CONFIGURED',
  );

  const httpErrorFetch = async () => ({ ok: false, status: 401, text: async () => 'Unauthorized', json: async () => ({}) });
  await assert.rejects(
    () => callLlmRewrite(samplePayload, config, { fetchImpl: httpErrorFetch }),
    /LLM_HTTP_401/,
  );

  const emptyFetch = async () => jsonResponse({ content: [] });
  await assert.rejects(
    () => callLlmRewrite(samplePayload, config, { fetchImpl: emptyFetch }),
    /LLM empty response/,
  );
});
