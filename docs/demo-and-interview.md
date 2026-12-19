# 面试任务演示与问答资料（Demo & Interview Guide）

> 对应面试任务（interview task）：AI-assisted simultaneous interpreting prototype（实时术语辅助网页原型）。
> 本文档把任务要求逐条对应到 TermPilot 的界面与代码，并给出 90 秒演示视频脚本、面试问答与演示前检查清单。
> 界面语言：页面右上角可切换 **EN / 繁體**，默认 English；录制英文视频用 English，面对香港本地听众可切到 繁體。
> 实时翻译：顶部 **语言** 下拉可选 **English → 中文** 或 **中文 → English**。点击 **开始聆听** 后，说英语会在英文转写下方自动显示中文参考译文（English 界面译成简体中文，繁體 界面译成繁體中文）；说中文（普通话）会在中文转写下方自动显示英文参考译文，并按英文译文在右栏给出术语提示；翻译经本机服务器 `/api/translate` 调用在线翻译服务，需要网络。
> 个性化：点击顶部 **个性化** 可选择 标准 / 商务 / 学术 / 生活 风格、填写个人偏好、上传个人语料库（句对 / 术语 / 文本），并根据说话者语速与表达自动微调当前风格；大模型配置与隐私边界见 [personalization.md](personalization.md)。

## 1. 面试任务六项完成标准对照

| 任务要求 / 完成标准 | 本项目对应位置 | 怎么验证 |
| --- | --- | --- |
| 网页可以正常打开 | `npm start` 后打开终端打印的地址（默认 <http://localhost:5173>）；零依赖，无需 `npm install` | 终端运行 `cd termpilot && npm start`，浏览器打开首页应显示「实时同传」与 TED 场景 |
| 点击按钮后能够识别英语语音 | 顶部右侧 **开始聆听 / 停止聆听**（`#micBtn`，Web Speech API：`en-US`、`continuous`、`interimResults`）；**需 Chrome 或 Edge**，Safari 不支持时按钮显示虚线样式并给出提示 | 在 Chrome / Edge 点击「开始聆听」，允许麦克风权限后对着麦克风说英语；状态变为「实时聆听中」 |
| 英语转录结果能够持续更新 | 麦克风：临时结果实时高亮，最终结果落为一句（`.mic-final`）；模拟演示：按官方时间轴逐词出现 | 说一句英语观察左侧字幕；或点击「播放 / 开始同传演示」观察逐词转写 |
| 识别到专业术语后显示中文翻译 | `src/core/matcher.js` 做词边界 + 最长非重叠匹配（不是 `includes()`），右栏术语卡显示英文、缩写、普通话、粤语（香港）、定义与上下文依据 | 说任务要求里的示例句（见第 2 节）：`Artificial intelligence is changing the healthcare industry.`，应看到 `artificial intelligence → 人工智能`、`healthcare → 医疗保健` |
| 模拟模式能够独立运行 | 两个场景：TED 2023 真实节选与香港特区政府 2026 演讲节选（均为真实音频 + 官方时间轴） | 不开启麦克风；点击场景标签切换到 TED 或香港场景 → 点击「播放 / 开始同传演示」，字幕按真实时间轴逐词出现并弹出术语卡；移动端 / 离线环境同样可演示 |
| 源代码和演示视频可以正常打开 | 源码在本仓库；演示视频脚本见第 3 节；本文件与 [README](../README.md) 均在 `docs/` | 打开 [README](../README.md) 按「3 分钟演示路线」操作 |

## 2. 任务示例术语与演示句

术语库已补齐任务要求里的 8 个示例术语（`data/glossary.js`）：

| 英文 | 缩写 / 变体 | 普通话 | 粤语（香港） | 状态 |
| --- | --- | --- | --- | --- |
| natural language processing | NLP | 自然语言处理 | 自然語言處理 | 候选扩展 |
| neural network | neural networks | 神经网络 | 神經網絡 | 候选扩展 |
| machine translation | machine translations | 机器翻译 | 機器翻譯 | 候选扩展 |
| speech recognition | ASR / automatic speech recognition / speech-to-text | 语音识别 | 語音識別 | 候选扩展 |
| deep learning | — | 深度学习 | 深度學習 | 候选扩展 |
| algorithm | algorithms | 算法 | 演算法 | 候选扩展 |
| healthcare | health care / health-care | 医疗保健 | 醫療保健 | 有语料实证（香港演讲 h04 出现 1 次） |
| diagnosis | diagnoses / medical diagnosis | 诊断 | 診斷 | 候选扩展 |

以下句子**对着麦克风朗读**都会触发对应中文提示（同一份朗读稿也保存在 [docs/mic-test-sentences.txt](mic-test-sentences.txt)，默认的 TED / 香港真实语料场景不包含这些句子）：

- `Recent advances in natural language processing and neural networks have significantly improved machine translation.` → 自然语言处理 / 神经网络 / 机器翻译
- `Artificial intelligence is changing the healthcare industry.` → 人工智能 / 医疗保健
- `Machine learning can improve medical diagnosis.` → 机器学习 / 诊断
- `Speech recognition and deep learning are changing how interpreters work.` → 语音识别 / 深度学习
- `An algorithm can suggest the right Chinese term in real time.` → 算法

选 **中文 → English** 后，也可以对着麦克风说中文，例如 `人工智能正在改变医疗保健行业。` → 英文参考译文 + `artificial intelligence` / `healthcare` 术语提示。

> 术语库共 84 条 = 52 条有演示语料实证 + 32 条候选扩展；其中 8 个领域：生成式 AI、教育通用、教育技术、学习科学、治理与伦理、香港场景、语言技术、医疗健康。候选扩展词条在弹窗里会标注「候选扩展词条 · 未入演示音频」，不会冒充已证实语料。

## 3. 90 秒演示视频脚本

推荐在 **Chrome 或 Edge** 录制。如果录制环境没有麦克风或只有 Safari，用 TED 或香港场景的 **播放 / 开始同传演示** 代替「开始聆听」环节（同样满足「模拟实时」要求）。

| 时间 | 画面操作 | 建议旁白（英文 / 中文） |
| --- | --- | --- |
| 0–15 秒 | 打开首页（默认「实时同传」TED 场景），镜头扫过顶部标题与两个场景标签 | “This is TermPilot, an AI-assisted simultaneous interpreting prototype. It listens to English speech, transcribes it in real time, and gives Chinese terminology hints to interpreters.” / 「这是一个面向同声传译员的术语辅助原型：实时转写英语讲话，并给出中文术语提示。」 |
| 15–45 秒 | 点击右上角 **开始聆听**，读出：`Artificial intelligence is changing the healthcare industry.` 再读 `Machine learning can improve medical diagnosis.` 展示左侧字幕实时出现；若没有麦克风，改为在 TED 场景点击 **播放 / 开始同传演示** 展示真实语料的模拟实时转写 | “The browser's Web Speech API turns my speech into an English transcript, shown word by word on the left.” / 「浏览器 Web Speech API 把语音转成文字，在左侧逐词显示。」 |
| 45–70 秒 | 镜头移到右栏：`artificial intelligence → 人工智能`、`healthcare → 医疗保健`、`machine learning → 机器学习`、`medical diagnosis → 诊断`；顺便展示术语高亮、最近术语条；可点 **简洁 / 标准 / 详细** 切换提示模式 | “When a glossary term appears, the system highlights it and immediately shows Mandarin and Cantonese equivalents. The panel is deliberately simple so it does not distract the interpreter.” / 「术语一出现就被高亮，并立即显示普通话与粤语（香港）译名；界面尽量简洁，避免干扰译员。」 |
| 70–90 秒 | 切到 TED / 香港真实语料演示（点击 **开始同传演示**）或展示「上下文依据」与「下载本场 JSON」 | “The prototype also works with real recorded speeches — a TED talk and a Hong Kong government speech — and shows the context behind each term. Future work includes context-aware terminology extraction and more accurate translation suggestions using language models.” / 「原型也支持真实演讲语料，并显示术语的上下文依据。未来可加入上下文感知的术语提取与更准确的译文建议。」 |

> 录制建议：开始前点一次 **专注演示**（或按 `F` 键）让画面只留简洁术语卡与播放条，主线讲完后再按一次 `F` 退出，展示上下文依据、三档提示与研究评估页；这样 90 秒内注意力不会被前瞻、历史、快捷键等次要控件分散。

## 4. 面试官可能问什么

**Q1. Why did you choose the Web Speech API?**
It is built into Chrome and Edge, needs no API key or server-side model, and fits a short prototype timeline. It also gives interim results, so the transcript can update while the speaker is still talking. The trade-off is that audio is sent to the browser's recognition service, so for confidential meetings the mic layer should be replaced by a local ASR model.
（选它是因为零依赖、支持临时结果、适合快速原型；代价是音频会发到浏览器厂商的识别服务，涉密场景需换本地 ASR。）

**Q2. How do you extract keywords?**
A pre-defined bilingual glossary (84 terms, with abbreviations and variants) is compiled into a matcher with word-boundary checks and longest non-overlapping matching — so `AI` does not match inside `said`, and `generative AI` is preferred over the shorter `AI`. A rolling context layer (previous 2 sentences / next 1 sentence) also links abbreviations to full forms and flags ambiguous short aliases for review.
（使用预定义双语词典 + 词边界 + 最长非重叠匹配；不是简单 `includes()`；还用前后句窗口做上下文消歧。）

**Q3. Why dictionary-based terminology extraction instead of a large language model?**
Given the two-to-three-hour development constraint, I prioritized a lightweight and reliable prototype. Dictionary-based matching gives fast, predictable, low-latency terminology suggestions without extra model inference or hallucinated translations. In future work I would explore context-aware extraction and translation suggestions using language models, while keeping the dictionary as a grounded fallback.
（在有限开发时间内优先轻量、快速、可预测的词典匹配，延迟低且不会编造译名；未来再引入上下文感知的模型，并保留词典作为可靠兜底。）

**Q4. Is the system truly real-time?**
Yes for the microphone path: Web Speech API returns interim results as the user speaks. The prototype also provides a **simulated real-time** mode: two real audio clips (TED 2023 talk and a Hong Kong government speech) are revealed along their official timeline with a fixed 1.2 s transcription delay and 0.3 s prompt delay, so the demo can run even without a microphone.
（麦克风路径是实时临时结果；另有模拟实时模式：两段真实音频时间轴 + 固定转写 / 提示延迟，保证没有麦克风也能演示。）

**Q5. What are the limitations?**
Speech recognition errors and network dependency (Web Speech API), limited glossary coverage (84 terms, 32 of them still candidates awaiting real-corpus validation), no speaker diarization, and no persistent event log yet. The context layer is rule-based, not a large language model.
（识别错误与网络依赖、词典覆盖有限、尚无说话人分离与持久化日志；上下文依据目前是规则消歧。）

**Q6. How would you improve it?**
Add context-aware terminology extraction (NER / keyphrase extraction / LLM), inject the glossary as ASR hotwords (already exported as `exports/hotwords.txt`), replace the browser speech service with a local ASR model for privacy, add Mandarin / Cantonese output evaluation with interpreters, and log prompt adoption for CAI metrics.
（引入上下文感知术语提取、把术语表作为 hotwords 注入 ASR、换本地 ASR 保护隐私、做译员评测与 CAI 指标。）

**Q7. How does it help interpreters?**
It does not replace the interpreter. It reduces the cost of retrieving a Chinese equivalent when a technical term suddenly appears, while keeping the latest term, recent terms and the transcript in one glance; the interpreter can switch between concise, standard and detailed prompts depending on cognitive load.
（不替代译员，只降低专业术语的检索负担；可切换简洁 / 标准 / 详细三档提示控制信息量。）

## 5. 演示前检查清单

- [ ] Node.js 20 或更高版本；在项目目录运行 `npm install`（本项目零依赖，可跳过）与 `npm start`。
- [ ] 用 **Chrome 或 Edge** 打开终端打印的地址（默认 `http://localhost:5173`）；Safari 不支持 Web Speech API 的实时识别，只能用模拟演示。
- [ ] 允许浏览器麦克风权限；确认系统输入设备是当前使用的麦克风；如需演示中译英，先在顶部 **语言** 下拉选择 **中文 → English**。
- [ ] 如需演示个性化：先在 [personalization.md](personalization.md) 配置大模型（或确认未配置时保留基础译文），点击顶部 **个性化** 选风格 / 上传语料；录屏时再展示译文旁的风格标签与说话者画像。
- [ ] 确认系统输出设备有声音（Mac 控制中心 → 声音）；播放条右侧有静音按钮与音量滑杆（`V` 键）。
- [ ] 若无麦克风 / 网络不稳，改用 TED 或香港真实语料场景的 **播放 / 开始同传演示**（无需麦克风与网络）。
- [ ] 运行 `npm test` 确认全部测试通过；`npm run check:exports` 确认导出文件为最新。
- [ ] 录屏时关闭其他通知；演示前先在 Chrome / Edge 里点击一次「开始聆听」确认权限已授予。
- [ ] 90 秒评审建议先按 **专注演示**（或 `F` 键）：只留简洁术语卡，退出后（再按 `F`）再展示上下文依据、三档提示与 JSON 下载。

## 6. 真实麦克风实测与 CAI 评测（闭环验证）

> 这一步得到的是**真实 ASR 数据**，用于替换 README「验证记录」里的「未实测」。需要在你自己的 Mac 上用 Chrome 或 Edge 手动完成（无头 Chromium / Safari 做不了）。

### 6.1 准备

1. 安装 **Google Chrome** 或 **Microsoft Edge**（Apple 芯片版）；本机目前只有 Safari，Safari 不支持 Web Speech API 的语音识别。
2. 运行 `cd termpilot && npm start`，在 Chrome / Edge 打开 `http://localhost:5173`。
3. 点击右上角 **开始聆听**，允许浏览器与 macOS 的麦克风权限（「系统设置 → 隐私与安全性 → 麦克风」里也要打开对应浏览器开关）。

### 6.2 朗读与导出

1. 停留在默认的 **TED** 场景即可（下面的朗读稿与默认场景无关，评测时用 `--ref` 指定参考文本）。
2. 点击 **开始聆听**，用正常语速读下面 5 句（即 [docs/mic-test-sentences.txt](mic-test-sentences.txt)，每句读完后稍停一下，让浏览器落为最终结果）：
   - `Artificial intelligence is transforming modern healthcare.`
   - `Machine learning can improve medical diagnosis.`
   - `Recent advances in natural language processing and neural networks have significantly improved machine translation.`
   - `Speech recognition and deep learning are changing how interpreters work.`
   - `An algorithm can suggest the right Chinese term in real time.`
3. 点击 **停止聆听**（或先读任意段落后停止），在底部状态条点 **导出本场 JSON**，浏览器会下载 `mic-session-YYYY-MM-DD-HH-MM-SS.json`（默认在「下载」文件夹）。

> 导出的 JSON 记录：`finals[]`（浏览器最终识别文本 + 到达时间）、`first_result_ms`（点击开始聆听 → 首个识别结果到达，含浏览器 ASR 与网络延迟）、`terms[]`（每个命中术语的 `detected_ms` 与 `ui_latency_ms` 界面响应耗时）、浏览器 User-Agent 与时间戳。

### 6.3 运行评测

```bash
cd termpilot
npm run eval:cai -- --ref docs/mic-test-sentences.txt --hyp ~/Downloads/mic-session-YYYY-MM-DD-HH-MM-SS.json
```

终端会输出：

- **WER**：转写与参考句子的词级错误率（替换 / 删除 / 插入分开计数）；
- **术语召回率 / 精确率**：10 个应提示术语里识别出几个、识别出的术语里有多少是参考中出现的；
- **首字结果到达**：`first_result_ms`（真实包含浏览器 ASR 延迟）；
- **平均界面响应**：`ui_latency_ms` 均值（仅界面耗时，不含 ASR）。

可选加 `--json result.json` 保存结果；`--ref <file>` 用自定义参考文本（`#` 开头的行会被忽略）；`--scenario` 可选 `ted-ai-education`（默认）或 `hk-ai-education-forum`，用于拿真实语料做参考；`--hyp` 也可以是纯文本转写文件（`.txt`）。

### 6.4 建议记录的实测表

重复 3 次（换不同环境或不同口音可再分组），把结果填入 README「验证记录」或自己的报告：

| 轮次 | 浏览器版本 | 首字结果到达 (ms) | WER | 术语召回 | 术语精确率 | 平均界面响应 (ms) |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Chrome / Edge xx | | | | | |

> 说明：Web Speech API 只返回文本与置信度，不返回词级时间戳与说话人，因此本脚本计算 WER 与术语召回 / 精确率，不计算 tcpWER / DER；`first_result_ms` 是端到端可观测延迟，不是纯 ASR 推理耗时。把这些结果写进报告时请同时注明浏览器、网络与朗读条件。

## 7. 相关文件

- 术语库：`data/glossary.js`（84 条，8 个领域）
- 真实语料场景：`data/scenarios.js` 中的 `TED_SCENARIO`（`ted-ai-education`）与 `HK_SCENARIO`（`hk-ai-education-forum`）
- 麦克风朗读稿：`docs/mic-test-sentences.txt`
- 语音识别适配：`src/engines/speech.js`
- 术语匹配：`src/core/matcher.js`；上下文消歧：`src/core/context.js`
- 热词表：`exports/hotwords.txt` / `exports/hotwords.json`；转写 Schema：`exports/transcript-schema.json`
- 评测脚本：`scripts/eval-cai.mjs`（`npm run eval:cai`）
- 研究评估与实验设计：[research-design.md](research-design.md)
- 验证状态与边界：[validation-status.md](validation-status.md)
