import test from 'node:test';
import assert from 'node:assert/strict';
import { toHant, translate } from '../src/i18n.js';
import { EN } from '../src/i18n/en.js';

test('toHant converts Simplified UI strings to Traditional Chinese', () => {
  assert.equal(toHant('实时同传'), '實時同傳');
  assert.equal(toHant('术语库'), '術語庫');
  assert.equal(toHant('语料与标注'), '語料與標註');
  assert.equal(toHant('研究评估'), '研究評估');
  assert.equal(toHant('开始聆听 停止聆听 专注演示'), '開始聆聽 停止聆聽 專注演示');
  assert.equal(toHant('香港特别行政区行政长官'), '香港特別行政區行政長官');
  assert.equal(toHant('别名表'), '別名表');
  assert.equal(toHant('Live Interpreting'), 'Live Interpreting');
});

test('English dictionary covers core UI labels and dynamic rules', () => {
  const keys = Object.keys(EN);
  assert.ok(keys.length >= 800, `EN dictionary too small: ${keys.length}`);
  const cjkValues = Object.entries(EN).filter(([, v]) => /[一-鿿]/.test(v));
  assert.equal(cjkValues.length, 0, `EN values still contain Chinese: ${cjkValues.slice(0, 5).map(([k]) => k).join(', ')}`);
  for (const key of ['实时同传', '术语库', '语料与标注', '研究评估', '开始聆听', '停止聆听', '专注演示', '英语 → 中文', '中文 → English', '语言', '请开始说中文。']) {
    assert.equal(typeof EN[key], 'string', `missing EN key: ${key}`);
  }
  assert.equal(translate('中文 → English'), 'Chinese → English');
  assert.equal(translate('英文'), 'EN');
  assert.equal(translate('实时同传'), 'Live Interpreting');
  assert.equal(translate('注意力'), '注意力'); // unknown strings fall back to source
  assert.equal(translate('热词注入 84 条 · 196 词形'), 'Hotwords: 84 terms · 196 forms');
  assert.equal(translate('跳到 00:14 的术语 artificial intelligence'), 'Jump to artificial intelligence at 00:14');
  assert.equal(translate('难度 3 / 5'), 'Difficulty 3 / 5');
});
