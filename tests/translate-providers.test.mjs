import test from 'node:test';
import assert from 'node:assert/strict';
import { translateText, normalizeTarget } from '../scripts/translate-providers.mjs';

const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

test('normalizeTarget maps Simplified / Traditional aliases and English', () => {
  assert.equal(normalizeTarget('zh-CN'), 'zh-CN');
  assert.equal(normalizeTarget('zh-Hans'), 'zh-CN');
  assert.equal(normalizeTarget('zh-Hant'), 'zh-TW');
  assert.equal(normalizeTarget('zh-TW'), 'zh-TW');
  assert.equal(normalizeTarget('en'), 'en');
  assert.equal(normalizeTarget('en-US'), 'en');
  assert.equal(normalizeTarget(''), 'zh-CN');
});

test('translateText supports Chinese source to English target', async () => {
  const calls = [];
  const out = await translateText('人工智能正在改变医疗保健行业。', {
    from: 'zh-CN',
    to: 'en',
    fetchImpl: async (url) => {
      calls.push(url);
      return jsonResponse(['Artificial intelligence is changing the healthcare industry.']);
    },
  });
  assert.deepEqual(out, { translation: 'Artificial intelligence is changing the healthcare industry.', provider: 'google-clients5' });
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes('sl=zh-CN'));
  assert.ok(calls[0].includes('tl=en'));

  const twCalls = [];
  await translateText('人工智慧正在改變醫療保健產業。', {
    from: 'zh-TW',
    to: 'en-US',
    fetchImpl: async (url) => { twCalls.push(url); return jsonResponse(['AI is changing healthcare.']); },
  });
  assert.ok(twCalls[0].includes('sl=zh-TW'));
  assert.ok(twCalls[0].includes('tl=en'));
});

test('translateText uses the first working provider and preserves target language', async () => {
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(url);
    if (url.includes('clients5.google.com')) return jsonResponse(['人工智能正在改变医疗保健。']);
    throw new Error('should not fall back');
  };
  const out = await translateText('  Artificial intelligence is changing healthcare.  ', { to: 'zh-Hans', fetchImpl: fakeFetch });
  assert.deepEqual(out, { translation: '人工智能正在改变医疗保健。', provider: 'google-clients5' });
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes('tl=zh-CN'));
  assert.ok(calls[0].includes('q=Artificial%20intelligence%20is%20changing%20healthcare.'));

  const twCalls = [];
  const twOut = await translateText('Artificial intelligence', {
    to: 'zh-Hant',
    fetchImpl: async (url) => { twCalls.push(url); return jsonResponse(['人工智慧']); },
  });
  assert.equal(twOut.translation, '人工智慧');
  assert.ok(twCalls[0].includes('tl=zh-TW'));
});

test('translateText falls back through providers and reports when all fail', async () => {
  const urls = [];
  const fakeFetch = async (url) => {
    urls.push(url);
    if (url.includes('clients5.google.com')) throw new Error('network down');
    if (url.includes('translate.google.com')) return jsonResponse([[['人工智能改变医疗。', 'AI changes healthcare.', null, null, 3]]]);
    throw new Error('unused');
  };
  const out = await translateText('AI changes healthcare.', { fetchImpl: fakeFetch });
  assert.equal(out.provider, 'google-gtx');
  assert.equal(out.translation, '人工智能改变医疗。');
  assert.equal(urls.length, 2);

  const mmFetch = async (url) => {
    if (url.includes('mymemory')) return jsonResponse({ responseData: { translatedText: '机器学习可以改善诊断。' } });
    throw new Error('blocked');
  };
  const mmOut = await translateText('Machine learning can improve diagnosis.', { fetchImpl: mmFetch });
  assert.equal(mmOut.provider, 'mymemory');
  assert.equal(mmOut.translation, '机器学习可以改善诊断。');

  const failFetch = async () => { throw new Error('offline'); };
  await assert.rejects(() => translateText('Hello world', { fetchImpl: failFetch }), /All translation providers failed/);
  await assert.rejects(() => translateText('   ', { fetchImpl: failFetch }), /Empty text/);
  await assert.rejects(() => translateText('x'.repeat(2001), { fetchImpl: failFetch }), /Text too long/);
});
