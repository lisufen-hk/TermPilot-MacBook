import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STYLE_PRESETS,
  parseCorpusFile,
  mergeCorpus,
  corpusCounts,
  corpusHasContent,
  analyzeSpeaker,
  adaptationHints,
  countUnits,
  selectRelevantCorpus,
  buildPersonalizationPayload,
  isPersonalizationActive,
  DEFAULT_PERSONALIZATION,
  EMPTY_CORPUS,
} from '../src/core/personalization.js';

test('style presets cover neutral, business, academic and daily registers', () => {
  assert.deepEqual(Object.keys(STYLE_PRESETS), ['neutral', 'business', 'academic', 'daily']);
  assert.equal(STYLE_PRESETS.business.label, '商务');
  assert.equal(STYLE_PRESETS.academic.label, '学术');
  assert.equal(STYLE_PRESETS.daily.label, '生活');
  for (const preset of Object.values(STYLE_PRESETS)) {
    assert.ok(preset.desc.length > 4 && preset.prompt.length > 10);
  }
});

test('parseCorpusFile parses TSV sentence pairs, terms and plain text', () => {
  const tsv = [
    'source\ttarget',
    'Artificial intelligence is changing education.\t人工智能正在改变教育。',
    'guardrail\t护栏',
    'personal tutor\t个人导师',
  ].join('\n');
  const parsed = parseCorpusFile('pairs.tsv', tsv);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.pairs.length, 1);
  assert.equal(parsed.pairs[0].target, '人工智能正在改变教育。');
  assert.equal(parsed.terms.length, 2);
  assert.ok(parsed.terms.some((t) => t.source === 'guardrail' && t.target === '护栏'));

  const txt = [
    '# 注释行忽略',
    'generative AI = 生成式人工智能',
    'guardrail => 安全护栏',
    '原文一句 ||| 译文一句。',
    'This is a plain style sample sentence.',
  ].join('\n');
  const plain = parseCorpusFile('notes.txt', txt);
  assert.equal(plain.ok, true);
  assert.ok(plain.terms.some((t) => t.source === 'generative AI' && t.target === '生成式人工智能'));
  assert.ok(plain.terms.some((t) => t.source === 'guardrail' && t.target === '安全护栏'));
  assert.ok(plain.pairs.some((p) => p.source === '原文一句' && p.target === '译文一句。'));
  assert.ok(plain.textLines.includes('This is a plain style sample sentence.'));
});

test('parseCorpusFile parses JSON corpora and rejects empty or unsupported files', () => {
  const json = JSON.stringify({
    terms: [{ term: 'AI literacy', translation: '人工智能素养' }],
    pairs: [{ source: 'Machine learning can improve diagnosis.', target: '机器学习可以改善诊断。' }],
    text: 'A short style sample.\nAnother sentence here.',
  });
  const parsed = parseCorpusFile('my-corpus.json', json);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.terms.length, 1);
  assert.equal(parsed.pairs.length, 1);
  assert.equal(parsed.textLines.length, 2);

  const empty = parseCorpusFile('empty.txt', '   \n# only comment\n');
  assert.equal(empty.ok, false);
  assert.ok(empty.warnings.length >= 1);
  const bad = parseCorpusFile('data.xlsx', 'binary');
  assert.equal(bad.ok, false);
  const badJson = parseCorpusFile('broken.json', '{oops');
  assert.equal(badJson.ok, false);
});

test('mergeCorpus deduplicates entries and reports counts', () => {
  const a = parseCorpusFile('a.tsv', 'guardrail\t护栏\nA full sentence here.\t完整句子。');
  const b = parseCorpusFile('b.tsv', 'guardrail\t护栏\nsafeguard\t保障措施');
  let corpus = EMPTY_CORPUS();
  corpus = mergeCorpus(corpus, a);
  corpus = mergeCorpus(corpus, b);
  assert.equal(corpus.files.length, 2);
  assert.equal(corpus.terms.length, 2);
  assert.equal(corpus.pairs.length, 1);
  assert.equal(corpusHasContent(corpus), true);
  assert.deepEqual(corpusCounts(corpus), { files: 2, terms: 2, pairs: 1, textLines: 0 });
});

test('countUnits counts English words and Chinese characters plus Latin tokens', () => {
  assert.equal(countUnits('Artificial intelligence is changing healthcare.', 'en'), 5);
  assert.equal(countUnits('人工智能正在改变医疗保健行业。', 'zh-CN'), 14);
  assert.equal(countUnits('AI 正在改变 healthcare 行业。', 'zh-CN'), 8);
  assert.equal(countUnits('', 'en'), 0);
});

test('analyzeSpeaker estimates rate and expression for English and Chinese', () => {
  const empty = analyzeSpeaker([], 'en');
  assert.equal(empty.samples, 0);
  assert.equal(empty.rateLabel, 'unknown');
  assert.deepEqual(adaptationHints(empty), []);

  // 14 words in 4.5 seconds ≈ 187 wpm (fast), formal vocabulary
  const enFast = analyzeSpeaker([
    { text: 'Therefore, the framework requires stakeholders to implement the policy and ensure significant assessment accordingly.', durationMs: 4500 },
  ], 'en');
  assert.equal(enFast.language, 'en');
  assert.ok(enFast.ratePerMin >= 165, `rate ${enFast.ratePerMin}`);
  assert.equal(enFast.rateLabel, 'fast');
  assert.equal(enFast.expression, 'formal');
  assert.ok(adaptationHints(enFast).some((h) => h.includes('语速偏快')));
  assert.ok(adaptationHints(enFast).some((h) => h.includes('表达正式')));

  // Chinese colloquial slow sentence: ~9 chars in 4 seconds = 135 cpm (slow), colloquial markers
  const zhSlow = analyzeSpeaker([
    { text: '嗯，其实这个东西挺好的吧。', durationMs: 4000 },
  ], 'zh-CN');
  assert.equal(zhSlow.language, 'zh-CN');
  assert.ok(zhSlow.ratePerMin != null && zhSlow.ratePerMin < 170, `rate ${zhSlow.ratePerMin}`);
  assert.equal(zhSlow.rateLabel, 'slow');
  assert.equal(zhSlow.expression, 'colloquial');
  assert.ok(adaptationHints(zhSlow).some((h) => h.includes('语速偏慢')));
  assert.ok(adaptationHints(zhSlow).some((h) => h.includes('表达口语化')));

  const medium = analyzeSpeaker([
    { text: 'The teacher explained the lesson to the class.', durationMs: 3000 },
    { text: 'Students asked several questions after the class.', durationMs: 3000 },
  ], 'en');
  assert.equal(medium.rateLabel, 'medium');
  assert.equal(medium.avgSentenceLength, 8);
});

test('selectRelevantCorpus only returns corpus items relevant to the current sentence', () => {
  const corpus = {
    terms: [
      { source: 'generative AI', target: '生成式人工智能' },
      { source: 'guardrail', target: '护栏' },
      { source: 'unrelated', target: '无关' },
    ],
    pairs: [
      { source: 'Generative AI needs a guardrail.', target: '生成式人工智能需要护栏。' },
      { source: 'Unrelated sentence about lunch.', target: '无关的午餐句子。' },
    ],
    textLines: ['A calm and formal sample sentence.'],
  };
  const selected = selectRelevantCorpus(corpus, 'Generative AI needs a guardrail.', '生成式人工智能需要护栏。');
  assert.equal(selected.terms.length, 2);
  assert.ok(selected.terms.every((t) => t.source !== 'unrelated'));
  assert.equal(selected.pairs.length, 1);
  assert.equal(selected.style_text_sample, 'A calm and formal sample sentence.');
});

test('buildPersonalizationPayload decides when rewrite is needed and includes speaker/corpus', () => {
  const personal = { ...DEFAULT_PERSONALIZATION(), style: 'business', toneNote: '多用主动语态', speakerAdaptive: true };
  const corpus = { terms: [{ source: 'guardrail', target: '护栏' }], pairs: [], textLines: [], files: [] };
  const speaker = analyzeSpeaker([{ text: 'Therefore, the policy requires significant assessment.', durationMs: 5000 }], 'en');
  const payload = buildPersonalizationPayload({
    personal,
    corpus,
    text: 'The guardrail policy requires assessment.',
    baseTranslation: '护栏政策需要评估。',
    sourceLang: 'en',
    targetLang: 'zh-CN',
    speaker,
  });
  assert.equal(payload.shouldRewrite, true);
  assert.equal(payload.style, 'business');
  assert.equal(payload.custom_instruction, '多用主动语态');
  assert.equal(payload.corpus.terms.length, 1);
  assert.equal(payload.corpus.counts.terms, 1);
  assert.ok(payload.speaker && payload.speaker.rate_label);
  assert.equal(payload.speaker.language, 'en');

  const quiet = buildPersonalizationPayload({
    personal: { ...DEFAULT_PERSONALIZATION(), speakerAdaptive: false },
    corpus: EMPTY_CORPUS(),
    text: 'Hello world.',
    baseTranslation: '你好，世界。',
    sourceLang: 'en',
    targetLang: 'zh-CN',
    speaker,
  });
  assert.equal(quiet.shouldRewrite, false);
  assert.equal(quiet.speaker, null);
  assert.equal(isPersonalizationActive(DEFAULT_PERSONALIZATION(), EMPTY_CORPUS()), false);
  assert.equal(isPersonalizationActive(personal, EMPTY_CORPUS()), true);
});
