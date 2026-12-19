// 动态文案的英文翻译规则：在 EN 精确查表未命中时按顺序匹配。
// 模式作用于「折叠空白 + 数字已替换为 ⟦N0⟧ 占位符」的键；占位符会在替换后还原为原数字。
// 捕获组中可能包含术语中文译名等内容数据，规则只翻译周边界面文字，保留数据原样。
export const EN_RULES = [
  // 进度条术语标记 tooltip：00:47 · education（教育）
  [/^⟦N0⟧:⟦N1⟧ · (.+)$/, (m, rest) => `⟦N0⟧:⟦N1⟧ · ${rest.replace(/^(.+)（(.+)）$/, '$1 ($2)')}`],
  // 术语标记 aria-label：跳到 00:47 的术语 education
  [/^跳到 ⟦N0⟧:⟦N1⟧ 的术语 (.+)$/, (m, term) => `Jump to ${term} at ⟦N0⟧:⟦N1⟧`],
  // 语料标签按钮 tooltip：查看「教育」词条
  [/^查看「(.+)」词条$/, (m, zh) => `View entry: ${zh}`],
  // 前瞻 / 历史 / 最近术语按钮 tooltip：固定「education」的提示
  [/^固定「(.+)」的提示$/, (m, en) => `Pin hint: ${en}`],
  // 最近术语按钮 tooltip：固定「education」；教育
  [/^固定「(.+)」；(.+)$/, (m, en, zh) => `Pin ${en} (${zh})`],
  // 术语 token tooltip：education · 教育（点击固定提示）
  [/^(.+) · (.+)（点击固定提示）$/, (m, en, zh) => `${en} · ${zh} (click to pin)`],
  // 难度 tooltip：难度 3 / 5
  [/^难度 ⟦N0⟧ \/ ⟦N1⟧$/, () => 'Difficulty ⟦N0⟧ / ⟦N1⟧'],
  // 术语库变体前缀：变体：…
  [/^变体：(.+)$/, (m, rest) => `Variants: ${rest}`],
  // 词频：TED 3 / 港 0
  [/^TED ⟦N0⟧ \/ 港 ⟦N1⟧$/, () => 'TED ⟦N0⟧ / HK ⟦N1⟧'],
  // 词条弹窗缩写标签：缩写 AI
  [/^缩写 (.+)$/, (m, abbr) => `Abbr. ${abbr}`],
  // 术语定位提示
  [/^「(.+)」不在当前场景语料中（候选扩展词条）。$/, (m, term) => `“${term}” is not in this scenario’s corpus (candidate extension).`],
  [/^「(.+)」不在当前场景语料中。$/, (m, term) => `“${term}” is not in this scenario’s corpus.`],
  [/^「(.+)」将在约 (⟦N\d+⟧:⟦N\d+⟧) 出现在原文中（当前尚未转写到该句）。$/, (m, term, time) => `“${term}” will appear in the transcript at about ${time} (not transcribed yet).`],
  // 语音识别错误兜底
  [/^语音识别出错（(.+)）。$/, (m, code) => `Speech recognition error (${code}).`],
];
