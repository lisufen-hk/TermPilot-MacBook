import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLOSSARY, DOMAINS } from '../data/glossary.js';
import { CORPUS_STATS } from '../data/glossary-stats.js';
import { buildHotwords } from '../src/core/hotwords.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('UI, scripts and docs contain no legacy names or stale counts', () => {
  const index = read('index.html');
  const navs = [...index.matchAll(/<button class="nav-btn"[^>]*>([^<]+)<\/button>/g)].map((m) => m[1].trim());
  assert.deepEqual(navs, ['实时同传', '术语库', '语料与标注', '研究评估']);
  assert.ok(index.includes('data-locale-btn="en"') && index.includes('data-locale-btn="zh-Hant"'), 'language switch buttons present');
  const files = [
    'index.html',
    'README.md',
    ...fs.readdirSync(path.join(ROOT, 'docs')).filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`),
    ...fs.readdirSync(path.join(ROOT, 'src/ui')).filter((f) => f.endsWith('.js')).map((f) => `src/ui/${f}`),
    'src/main.js',
  ];
  const forbidden = /同传台|合作方案|术语库\s*65|术语库\s*76|热词注入\s*76\s*条|术语库 <span class="count">65|课程示例 · 文本|course-sample-text|COURSE_DEMO|课程 brief|课程演示|course-demo|~\/coding|同传翻译/;
  for (const rel of files) {
    const text = read(rel);
    assert.ok(!forbidden.test(text), `${rel} still contains a legacy name or stale count`);
  }
  // main.js 只保留 #/pitch 的兼容重定向，不出现旧页面文案
  const main = read('src/main.js');
  assert.ok(main.includes("raw === 'pitch'"));
  assert.ok(!/合作方案|同传台/.test(main));
});

test('README and docs counts match the computed glossary and corpus stats', () => {
  const readme = read('README.md');
  const glossaryCount = GLOSSARY.length;
  const attested = GLOSSARY.filter((t) => t.attested).length;
  const candidate = GLOSSARY.filter((t) => t.candidate).length;
  const hotwords = buildHotwords(GLOSSARY).length;
  const {
    ted: { sentences: tedSentences, hits: tedHits, uniqueTerms: tedUnique },
    hk: { sentences: hkSentences, hits: hkHits, uniqueTerms: hkUnique },
  } = CORPUS_STATS;
  assert.equal(DOMAINS.length, 8);
  assert.equal(glossaryCount, 84);
  assert.equal(attested, 52);
  assert.equal(candidate, 32);
  assert.equal(hotwords, 196);
  assert.ok(readme.includes(`${glossaryCount} 条`), 'README should mention glossary count');
  assert.ok(readme.includes(`${attested} 条`) && readme.includes(`${candidate} 条`), 'README should mention attested/candidate counts');
  assert.ok(readme.includes(`${hotwords} 个热词形`), 'README should mention hotword count');
  assert.ok(readme.includes(`TED 2 分钟节选命中 ${tedUnique} 条 / ${tedHits} 次`), 'README TED stats');
  assert.ok(readme.includes(`香港演讲节选命中 ${hkUnique} 条 / ${hkHits} 次`), 'README HK stats');
  assert.ok(readme.includes(`两段真实语料共 ${tedSentences + hkSentences} 句`), 'README schema sentence count');
  assert.ok(readme.includes(`${tedSentences} 句`) && readme.includes(`${hkSentences} 句`), 'README sentence counts');
  assert.ok(readme.includes('docs/screenshots/'), 'README should reference fresh screenshots');
  const spec = read('docs/annotation-spec.md');
  assert.ok(spec.includes(`${glossaryCount} 条`) && spec.includes(`${hotwords} 个热词形`));
  assert.ok(readme.includes('docs/demo-and-interview.md') && readme.includes('docs/validation-status.md'));
  assert.ok(readme.includes('docs/personalization.md'), 'README should link the personalization guide');
  assert.ok(readme.includes('交付清单 / Submission'), 'README should have a submission block');
  assert.ok(readme.includes('cd termpilot'), 'README quick-start should use the clean termpilot path');
  const pz = read('docs/personalization.md');
  for (const kw of ['商务', '学术', '生活', 'TERMPILOT_LLM_API_KEY', '~/.termpilot-llm.json', '个人语料库', '语速']) {
    assert.ok(pz.includes(kw), `personalization.md missing: ${kw}`);
  }
});

test('fresh screenshots exist and are linked from README', () => {
  const readme = read('README.md');
  const shots = [
    'live-desktop.png',
    'live-focus.png',
    'live-zh-hant.png',
    'personalization.png',
    'mic-translate.png',
    'mobile-live-zh-hant.png',
    'research.png',
    'glossary.png',
    'corpus-schema.png',
    'mobile-live.png',
  ];
  for (const file of shots) {
    const abs = path.join(ROOT, 'docs/screenshots', file);
    assert.ok(fs.existsSync(abs), `missing screenshot docs/screenshots/${file}`);
    assert.ok(fs.statSync(abs).size > 20000, `screenshot ${file} looks empty`);
    assert.ok(readme.includes(`docs/screenshots/${file}`), `README should embed docs/screenshots/${file}`);
  }
});

test('demo and interview doc covers interview task requirements and real-mic evaluation steps', () => {
  const doc = read('docs/demo-and-interview.md');
  for (const kw of [
    '网页可以正常打开',
    '点击按钮后能够识别英语语音',
    '英语转录结果能够持续更新',
    '识别到专业术语后显示中文翻译',
    '模拟模式能够独立运行',
    '90 秒演示视频脚本',
    'Why did you choose the Web Speech API',
    '导出本场 JSON',
    'npm run eval:cai',
    '面试任务',
    'cd termpilot',
  ]) {
    assert.ok(doc.includes(kw), `demo-and-interview missing: ${kw}`);
  }
  assert.equal(fs.existsSync(path.join(ROOT, 'docs/course-demo.md')), false, 'old course-demo.md should be removed');
});
