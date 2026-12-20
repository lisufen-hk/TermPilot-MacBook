# TermPilot · 同传术语副驾

## 交付清单 / Submission

> 面试任务（interview task）提交信息。

- **源码 / Source repository**: <https://github.com/lisufen-hk/TermPilot-MacBook>
- **源码压缩包 / Source archive**: `termpilot.zip`（随邮件附件提交；亦可从 Google Drive 文件夹下载）
- **演示视频 / Demo video**: <https://drive.google.com/file/d/1N2xgxA6FOlJi4MiwLAX4KMr2zrX-PeYI/view?usp=sharing>
- **姓名 / Name**: Sufen Li（李素芬）
- **邮箱 / Email**: 26440652@life.hkbu.edu.hk
- **电话 / Phone**: 130-1602-0506
- **日期 / Date**: 2026-12-20
- **30-second summary (English)**:

  > TermPilot is a zero-dependency web prototype for simultaneous interpreters. It listens to English or Mandarin speech in real time through the browser's Web Speech API, highlights specialized terms in a streaming transcript, and immediately shows Mandarin, Cantonese (Hong Kong) or English equivalents with context disambiguation and a 300 ms prompt-latency target. Optional LLM-based personalization adapts translations to business, academic or everyday style, a user-uploaded corpus and the speaker's pace. It also ships with two real recorded speech excerpts — a TED 2023 talk and a Hong Kong SAR Government speech — an 84-term bilingual glossary, reference translations, annotation specs, and a CAI evaluation script for real microphone sessions.

面向同声传译员的网页原型：**英语语音（模拟实时或实时麦克风）→ 流式转写 → 高亮关键术语 → 立即给出普通话 / 粤语（香港）译名提示**。同时交付双语术语库（84 条）、两段真实公开演讲节选（TED + 香港特区政府英文演讲）、句级对齐语料、中文参考译文、标注规范、版权与伦理清单，以及面向「三语语音库」团队的研究评估与实验设计。

界面提供 **English / 繁體中文** 两个语言版本（页面右上角一键切换、记住选择，默认 English）：四个页面、弹窗、按钮、提示、无障碍标签全部随语言切换；术语的普通话 / 粤语（香港）译名与中文参考译文作为数据保持原样。

在借鉴 [microsoft/VibeVoice](https://github.com/microsoft/VibeVoice) 的工程路线上，原型已经落地了 4 件不依赖真实 ASR 的事：**统一转写 Schema（Who / When / What）**、**热词表导出（84 条术语 → 196 个热词形）**、**提示延迟指标（卡片显示 300 ms）**、**滚动上下文消歧（卡片显示「上下文依据」）**。VibeVoice 本身**尚未接入**。

面试任务（interview task）的六项完成标准对照、任务示例句、90 秒演示视频脚本与面试问答见 **[docs/demo-and-interview.md](docs/demo-and-interview.md)**；任务要求里的示例术语（natural language processing、neural networks、machine translation、speech recognition、deep learning、algorithm、healthcare、diagnosis）已补入术语库，麦克风朗读稿见 [docs/mic-test-sentences.txt](docs/mic-test-sentences.txt)。

> 演示原型，非商业用途。TED 片段版权归 TED 及讲者所有；香港片段为香港特区政府公开英文演讲节选（© The Government of the Hong Kong Special Administrative Region），仅作节选演示并署名；术语译名待领域专家与粤语母语审校，部分香港制度词条为候选扩展。

## 立即运行

需要 Node.js 20 或更高版本（开发时使用 Node 26），**不需要 `npm install`**，项目零第三方依赖。

```bash
cd termpilot
npm start
```

终端会打印本地地址，默认是 `http://localhost:5173`（端口被占用会自动换下一个，以终端输出为准）。在浏览器打开该地址即可。

其他命令：

```bash
npm test                  # 62 项单元测试、数据完整性、CAI 评测、翻译上游、个性化、i18n 与文档漂移检查
npm run check:exports     # 检查 exports/ 下的导出文件是否为最新，并打印语料统计
npm run build:exports     # 修改 data/ 后重新统计词频并生成全部导出文件
npm run eval:cai -- --ref docs/mic-test-sentences.txt --hyp <mic-session.json|transcript.txt>
                          # 用真实麦克风导出或纯文本转写计算 WER、术语召回 / 精确率与实测延迟
                          # 也可用 --scenario ted-ai-education 或 hk-ai-education-forum 以真实语料为参考
```

> 为什么需要本地服务器：页面用原生 ES Modules 与 `fetch` 加载数据，直接双击 `index.html`（`file://`）会被浏览器拦截。

## 3 分钟演示路线

1. 打开 `实时同传`，看到空状态与右侧「即将出现」术语卡；点击转写区顶部的 **播放** 按钮（或空状态里的 **开始同传演示**）。顶部右侧的 **开始聆听 / 停止聆听** 用于实时麦克风（Web Speech API，需 Chrome / Edge；Safari 不支持时按钮显示虚线样式并给出提示）。90 秒评审时可按 **专注演示**（或 `F` 键）：一键切到简洁提示并隐藏前瞻、历史、Profile、快捷键等次要控件，再按一次退出。
2. 观察转写区标题栏的「热词注入 84 条 · 196 词形」与「模拟实时 · 转写 1.2s · 提示 0.3s」指标：播放中字幕比音频慢约 1.2 秒，术语面板再慢 0.3 秒，开场先显示「正在接收音频流…」；暂停、拖动时字幕立即追平。
3. 左栏逐词转写并即时高亮术语；右栏「当前术语」随语音更新，显示普通话、粤语（香港）、缩写 / 变体、定义、来源、**提示延迟 300 ms** 与**上下文依据**（如「完整形式」或「前文呼应：前 1 句（h02）出现完整形式『Research and Development』」）。顶部工具栏可切换 **提示模式：简洁 / 标准 / 详细**，右栏底部显示当前译员 Profile。
4. 把进度条拖到 **00:47**：`personal tutor` → 个人导师 / 私人補習老師、個人導師。点击正文中的高亮术语可把它**固定**在右栏；点击右侧卡片或「定位原文」会滚动到左侧对应句子并高亮约 2 秒。卡片下方「最近术语」保留最近 3 个术语，点击即可固定。
5. 让片段播放到结尾，查看 **本场小结**（24 次命中 / 15 个不同术语 / 片段内覆盖率 100% / 平均提示延迟 300 ms），可点击 **下载本场 JSON（Who / When / What）** 获取 `{speaker, start_ms, end_ms, text, terms[]}` 结构的复盘数据。
6. 切到 **香港 · AI 与教育演讲**，点击播放：这是**真实录音**——2026 国际院士香港论坛上香港特别行政区行政长官李家超的英文视频致辞节选（1 分 53 秒，官方英文原声），上方列出政府新闻处新闻稿与 ISD webcast 视频来源链接。演示 `AI+ Initiative`、香港人工智能研发院（AIRDI）、`InnoHK`、香港生成式人工智能研发中心（HKGAI）、港话通（HKChat）、`STEAM`、公帑资助大学、香港未来人才深造奖学金计划（FTSS）、`healthcare` 等 16 个术语（21 次命中）；长术语把缩写 AIRDI 放在第一视觉层级。
7. 打开顶部 `术语库`、`语料与标注`、`研究评估` 三个页面查看完整交付物。

> 实时麦克风模式下，顶部 **语言** 下拉可选 **English → 中文** 或 **中文 → English**：选英语时读任务要求里的示例句（如 `Artificial intelligence is changing the healthcare industry.`、`Machine learning can improve medical diagnosis.`、`Recent advances in natural language processing and neural networks have significantly improved machine translation.`）会触发中文术语提示（5 句完整朗读稿见 [docs/mic-test-sentences.txt](docs/mic-test-sentences.txt)）；选 **中文 → English** 后说普通话（如 `人工智能正在改变医疗保健行业。`），左侧显示中文转写，句下自动给出英文参考译文，并按英文译文在右栏给出术语提示。

> 点击顶部 **个性化** 可切换 **标准 / 商务 / 学术 / 生活** 风格、填写个人偏好、上传自己的语料库（句对 / 术语 / 文本），并按说话者语速与表达自动微调当前风格。个性化改写需要配置大模型接口，配置方法与隐私边界见 [docs/personalization.md](docs/personalization.md)；未配置时保留基础译文。

键盘快捷键：`空格` 播放 / 暂停，`←` / `→` 后退 / 前进 5 秒，`R` 重播，`1`–`4` 切换 0.75× / 1× / 1.25× / 1.5×，`T` 开关参考译文，`M` 开始 / 停止聆听（实时麦克风），`F` 专注演示开 / 关，`V` 静音 / 取消静音，`?` 打开说明，`Esc` 关闭弹窗 / 取消固定。

> 听不到声音时：先看 Mac 控制中心的声音输出设备是不是蓝牙耳机（而不是 MacBook 扬声器），再看 Safari 标签页是否被右键静音；播放条右侧有静音按钮与音量滑杆，「快捷键」面板底部可以「在新标签页直接打开当前音频」做对照测试。

## 界面截图（2026-12-19 当前版本）

以下截图均由当前代码在 `1440×900` / `390×844` 下重新生成；界面默认 **English**，右上角可切换 **EN / 繁體**（导航：Live Interpreting / Glossary / Corpus & Annotation / Research & Evaluation；繁體：實時同傳 / 術語庫 / 語料與標註 / 研究評估），术语库为 84 条，与正文一致：

| 实时同传 · English 标准提示 | 实时同传 · Focus Mode（`F`） |
| --- | --- |
| ![Live Interpreting](docs/screenshots/live-desktop.png) | ![Focus Mode](docs/screenshots/live-focus.png) |

| 实时同传 · 繁體中文 | 个性化设置（English） |
| --- | --- |
| ![實時同傳 繁體](docs/screenshots/live-zh-hant.png) | ![个性化设置](docs/screenshots/personalization.png) |

| 研究评估（English） | 术语库（English · 84 条） |
| --- | --- |
| ![研究评估](docs/screenshots/research.png) | ![术语库](docs/screenshots/glossary.png) |

| 语料与标注 · Schema 与热词导出（English） | 移动端 390×844（English） |
| --- | --- |
| ![语料与标注](docs/screenshots/corpus-schema.png) | ![移动端](docs/screenshots/mobile-live.png) |

| 移动端 390×844 · 繁體中文 | 实时麦克风 · 中英双向翻译（English） |
| --- | --- |
| ![移动端 繁體](docs/screenshots/mobile-live-zh-hant.png) | ![实时麦克风自动翻译](docs/screenshots/mic-translate.png) |

## 已实现的功能

| 模块 | 内容 |
| --- | --- |
| 实时同传 | 两段真实音频时间轴驱动的逐词转写；播放中模拟 1.2s 转写延迟与 0.3s 提示延迟，暂停 / 拖动立即追平、恢复播放不回退；句末才显示中文参考译文（可关闭）；行内术语高亮（长术语在完整揭示前先以 `.is-partial` 虚线下划线标出，与右栏卡片指向同一条术语）；当前术语大字卡 + 最近术语条（3 条）+ 未来 2 个术语前瞻 + 已出现历史；三档提示模式（简洁 / 标准 / 详细）与译员 Profile；**专注演示（`F` 键 / 按钮）**：简洁提示 + 隐藏前瞻 / 历史 / 最近术语 / Profile / 快捷键 / 热词标记 / 面板标签，再按恢复原模式；卡片 ↔ 原文双向定位；长术语缩写优先排版；两行演讲署名与官方来源链接；**热词注入标记（84 条 · 196 词形）**；**卡片提示延迟（300 ms）与上下文依据（滚动上下文消歧）**；**本场 JSON 下载（`termpilot.transcript.v1`）**；进度条术语标记；播放 / 暂停主按钮、转写区顶部播放按钮、倍速、重播、±5 秒；静音按钮与音量滑杆（`V` 快捷键）；「回到最新」；本场小结；场景切换；桌面窗口内刚好占满一屏，播放条不被裁切 |
| 实时麦克风 | 顶部 **语言** 下拉可选 **English → 中文**（Web Speech API `en-US`）或 **中文 → English**（`zh-CN`，普通话）；**开始聆听 / 停止聆听** 按钮调用浏览器 Web Speech API（`SpeechRecognition` / `webkitSpeechRecognition`、`continuous`、`interimResults`、自动续听），临时结果实时高亮并触发术语卡，最终结果落为转写句；**每句确认后自动给出参考译文**（English → 中文：英文句下方显示中文译文，界面为 English 时译成简体中文 zh-CN，界面为 繁體 时译成繁體中文 zh-TW；中文 → English：中文句下方显示英文译文，并按英文译文匹配术语库在右栏给出中文术语提示；翻译中显示「正在翻译…」，失败显示「翻译暂不可用」与「重试」）；翻译由本机服务器 `POST /api/translate` 代理（`scripts/translate-providers.mjs` 支持 en↔zh 双向，依次尝试 Google clients5 → Google gtx → MyMemory，内存缓存相同句子，只发送句子文本、不上传音频）；麦克风模式底部显示「识别状态：聆听中 · 已识别术语：N 个（M 次）」与 **导出本场 JSON**（`termpilot.mic-session.v1`，记录 `language`、`direction`、`personalization`、`speaker_profile`、`first_result_ms`、`finals[]`（含 `translation` / `base_translation` / `translation_lang` / `translation_state` / `style` / `rewrite_state`）、`terms[].ui_latency_ms`，供 `npm run eval:cai` 计算真实 WER 与术语召回）；所选语言记入 `localStorage`；不支持的浏览器给出明确提示并保持模拟模式（按钮显示虚线样式与提示 title）；界面明确提示第三方语音识别与在线翻译隐私边界；指标条改为「实时麦克风 · 延迟取决于浏览器」；卡片显示「界面响应 X ms」（仅界面耗时，ASR 延迟未计入） |
| 个性化翻译 | 顶部 **个性化** 弹窗：**标准 / 商务 / 学术 / 生活** 四种场合风格 + 个人偏好文本（最多 240 字）；**个人语料库**上传 `.txt / .md / .csv / .tsv / .json`（平行句对、术语表、纯文本），在浏览器本地解析、去重并保存到 `localStorage`，只把与当前句相关的术语 / 句对 / 风格样本发给模型；**说话者画像**按每句识别耗时估算语速（英文词/分、中文字/分）、表达正式度、平均句长与口头语次数，并在所选风格内自动微调（语速快→更简洁，慢→更完整，正式/口语化→相应语气，长句→分句）；**大模型改写**经本机 `POST /api/rewrite`（`scripts/llm-rewrite.mjs`，支持 OpenAI 兼容与 Anthropic 兼容接口，密钥只在本机环境变量 / `~/.termpilot-llm.json`）；未配置或失败时保留基础译文并显示重试；译文旁显示风格标签；**交互可解释**：提示词只发送相关语料，不微调模型 |
| 术语库 | 84 条术语的搜索、8 个领域筛选、「仅看演示音频中出现的术语」、候选扩展词标记、完整词条弹窗（全部字段）与 CSV / JSON 下载 |
| 语料与标注 | 两套真实场景的句级平行文本表（时间、说话人、英文、中文参考译文、术语标签、难度）；标注字段规范；**统一转写 Schema 与热词导出区块（含示例 JSON 与下载）**；难度锚点；译员表现评分 rubric；10 个公开数据集选型；PDPO 与伦理清单 |
| 研究评估 | 把原型作为实验刺激与交互工具的实验设计：RQ1–RQ4 与 H1–H3、学生 / 职业译员被试与样本量、2 × 4 混合设计、四种提示条件、指标表（rubric、EVS、NASA-TLX、SUS、眼动、行为日志、访谈）、单次流程、线性混合模型分析计划、粤语 / 香港本地化动机、12–16 周准备里程碑、诚实边界，以及「借鉴 VibeVoice 的技术点」、CAI 指标与「不照搬的地方」 |
| 界面语言 | **English / 繁體中文** 双版本（`src/i18n.js` + `src/i18n/en.js` + `src/i18n/s2t.js`）：右上角 EN / 繁體 切换、`localStorage` 记住选择，默认 English；四个页面、术语卡、弹窗、toast、快捷键说明、aria-label / title / placeholder 全部随语言切换；术语译名、定义、例句与中文参考译文作为数据保持原样；繁體由 OpenCC 简繁映射离线转换 |

## 数据与内容

| 资产 | 数量 / 说明 |
| --- | --- |
| 真实语料 1：TED | TED 2023 Sal Khan《How AI could save (not destroy) education》**0:00–2:10**，音频 130.5 秒，整理为 20 个句级片段，含逐句中文参考译文、说话人、难度 1–5 |
| 真实语料 2：香港特区政府演讲 | 2026 国际院士香港论坛行政长官英文视频致辞节选，2026-04-14，**1 分 53 秒**（对应完整视频约 2:33–4:26），音频 113.2 秒，整理为 11 个句级片段；来源 info.gov.hk 新闻稿官方逐字稿 + ISD webcast 视频 id 19038 |
| 术语库 | **84 条**（目标 40–100），8 个领域：生成式 AI 10、教育通用 7、教育技术 16、学习科学 11、治理与伦理 10、香港场景 22、语言技术 6、医疗健康 2 |
| 语料实证术语 | **52 条**在演示语料（TED 全篇约 2,997 词 + 香港演讲节选 11 句）中实际出现；TED 2 分钟节选命中 15 条 / 24 次，香港演讲节选命中 16 条 / 21 次，两段演示音频合计覆盖 30 条（重叠 1 条：artificial intelligence）；`healthcare` 在香港演讲 h04 出现 1 次，成为实证词条 |
| 候选扩展术语 | **32 条**（如 LegCo、PDPO、code-switching、pilot scheme、trilingual corpus，以及语言技术 / 医疗健康扩展的 natural language processing、neural network、machine translation、speech recognition、deep learning、algorithm、diagnosis）：`freq = 0`、`candidate = true`，尚未在真实语料中验证 |
| 统一转写 Schema | `exports/transcript-schema.json`：两段真实语料共 31 句，字段为 `{speaker, start_ms, end_ms, text, terms[]}`（`termpilot.transcript.v1`）；每条术语含 `term_id`、`surface`、毫秒起止、`prompt_latency_ms: 300` 与 `context`（上下文依据） |
| 热词表 | `exports/hotwords.txt`（一行一个热词，可直接作为 ASR hotword 列表）与 `exports/hotwords.json`（含 term_id、kind、domain、难度、实证状态）：84 条术语 → 196 个热词形（含 16 个缩写、118 个多词短语） |
| 导出文件 | `exports/glossary.csv`、`glossary.json`、`ted-excerpt-parallel.csv/.json`、`hk-ai-education-forum-parallel.csv/.json`、`transcript-schema.json`、`hotwords.txt`、`hotwords.json` |

### 术语库字段

| 字段 | 含义 |
| --- | --- |
| `id` | 稳定标识符（kebab-case） |
| `domain` | 领域 |
| `en` / `abbr` | 英文术语 / 缩写（无则空字符串） |
| `variants` | 英文变体、复数或缩写形式，用于匹配 |
| `zhMandarin` / `zhCantonese` | 普通话（简体） / 粤语（香港繁体书面语）译名 |
| `yueNote` | 粤语口语用法说明（可选，例如「出貓」为口语，正式文件用「作弊」） |
| `definition` | 中文定义 |
| `exampleEn` / `exampleZh` | 英文例句与中文翻译 |
| `source` | 语料来源；候选扩展词条标为「候选扩展词条（待真实语料验证）」 |
| `freq` / `freqTed` / `freqHk` | 合计词频 / TED 全篇词频 / 香港演讲节选词频；候选词条为 0 |
| `inClip` | 是否出现在 TED 2 分 10 秒节选 |
| `inHkExcerpt` | 是否出现在香港政府演讲 1 分 53 秒节选 |
| `inExcerpt` | 是否出现在任一演示音频节选（`inClip || inHkExcerpt`） |
| `attested` / `candidate` | 是否有演示语料实证 / 是否为候选扩展词条 |
| `difficulty` | 术语难度 1–5（5 最难） |

`data/glossary.js` 保存词条原文；`data/glossary-stats.js` 是 `npm run build:exports` 自动生成的统计文件，请勿手改。

### 香港真实语料来源与署名

- 新闻稿与官方英文逐字稿：<https://www.info.gov.hk/gia/general/202604/14/P2026041300506.htm>（Speech by CE at 2026 International Academicians Hong Kong Forum (English only) (with video), 14 April 2026）。
- 视频：ISD webcast `https://isd.wecast.hk/vod/?id=19038`，取英文 floor 原声道，截取约 2:33–4:26。
- 版权：© The Government of the Hong Kong Special Administrative Region。info.gov.hk 的 Important Notices 允许为非转售目的下载、复制与分发，条件是内容准确、注明来源并承认版权；本项目仅作非商业演示并署名，公开或商用前须复核 ISD webcast 条款。
- 句级时间轴：由 faster-whisper 词级时间戳与官方逐字稿锚点对齐并抽查，属于演示级对齐（约 ±0.2–0.3 秒），不是逐句人工听审的正式语料标准。

### 工程路线：借鉴 VibeVoice 的技术点

参考 [microsoft/VibeVoice](https://github.com/microsoft/VibeVoice) 官方 README 的能力（VibeVoice-ASR 支持长音频、Who / When / What 结构化输出与自定义 hotwords；Streaming 版本按音频 chunk 增量输出；BitNet 版本用端侧量化把模型从 4.62 GB 压到 1.58 GB，3+ CPU 线程 RTF < 1；具体语言列表、上下文长度与 demo 形态以仓库当前版本为准）规划从演示原型到真实 ASR 的迁移。**VibeVoice 当前尚未接入本原型**，完整表格、CAI 指标与「不照搬的地方」见「研究评估」页与 [docs/research-design.md](docs/research-design.md) 第 8 节。

| 技术点 | 借鉴到 TermPilot | 原型已落地 / 下一步 |
| --- | --- | --- |
| 增量流式解码 | 把「整句出字幕」改成每 0.5–1s 出 interim 片段、术语命中即弹卡片；页面先用 1.2s 转写 + 0.3s 提示的模拟管线验证交互 | 已落地逐词流式揭示、模拟延迟、300 ms 提示延迟与等待占位；下一步用流式模型替换模拟时钟，测首字延迟与 WER |
| 热词 / 上下文注入 | 84 条术语（英文全称 + 缩写 + 变体）展开为 196 个热词导出；模拟匹配复用同一别名表 | 已落地 `exports/hotwords.txt` / `.json` 与界面「热词注入 84 条 · 196 词形」标记；待接入真实 ASR 解码注入 |
| 统一结构化输出（Who / When / What） | 转写数据统一为 `{speaker, start_ms, end_ms, text, terms[]}`；时间轴、说话人、回放、复盘复用同一 Schema | 已落地 `termpilot.transcript.v1`、`exports/transcript-schema.json`、每句 DOM `data-*` 字段与本场 JSON 下载；待接入模型时间戳与说话人分离 |
| 长上下文（整场会议全局上下文） | 用滚动上下文窗口做术语消歧：前 2 句 / 后 1 句，把缩写与简称回到完整形式，多义短别名用语境关键词校验，并在卡片显示「上下文依据」 | 已落地每条命中的上下文依据（完整形式 / 本句呼应 / 前文呼应 / 后文呼应 / 邻句语境 / 上下文词义 / 待复核 / 字面匹配）；下一步用 60 分钟级长上下文做跨段术语消歧 |
| 多语言 + 中英混说 | 对应粤语 / 普通话 / 英语三语语料；术语库保留普通话与粤语（香港）两套译名 | 已落地双语译名与粤语（香港）提示、32 条候选扩展词条；粤语 ASR 与真实中英混说识别未接入 |
| 流式服务工程 | 前端用 SSE / WebSocket 接增量事件，后端先模拟流再替换 VibeVoice / Whisper | 未开始；研究实验版先定义事件 schema |
| CPU 量化端侧部署（BitNet） | 对应「译员笔记本本地跑、音频不出机器」的隐私叙事 | 未开始；原型无本地 ASR，需评估 Apple Silicon 上的端侧延迟、内存与粤语 / 港式英语准确率 |
| 微调代码（finetuning-asr） | 用香港本地演讲语料 / 术语做领域适配 | 未开始；现有 2 段真实语料与 84 条术语可作为领域适配种子与评测集 |
| 评测指标（tcpWER / DER） | 自定义 CAI 指标：术语召回率 / 精确率、术语提示延迟、误报率、识别 WER、提示采纳率 | 部分落地：提示延迟 300 ms 与上下文置信度已在界面展示；其余需要实验版日志与真实 ASR |

**不照搬的地方**：① 非流式 60 分钟版首字延迟太高，只适合会后复盘 / 语料转写；② 不把 7B 模型当唯一依赖——演示现场可能没有 GPU，必须保留模拟模式 / Web Speech 兜底；③ 不把 hotwords 当术语抽取——hotwords 只影响识别，术语抽取、翻译、难度判断仍由 matcher / 术语库 / LLM 层完成。

> 能力描述以 VibeVoice 官方仓库为准；使用前须核对其许可、研究用途声明及粤语 / 香港口音支持情况。

## 目录结构

```text
termpilot/
├── index.html                 单页入口（四个视图 + 词条弹窗 + 隐藏 audio）
├── package.json               仅含脚本，无依赖
├── assets/
│   ├── audio/                 TED 节选（130.5 秒）+ 香港政府演讲节选（113.2 秒）
│   ├── fonts/                 本地打包的 Latin 字体（OFL）
│   └── favicon.svg
├── data/
│   ├── glossary.js            84 条术语原文与合并逻辑
│   ├── glossary-stats.js      自动生成的词频 / inClip / inHkExcerpt / 候选状态统计
│   ├── scenarios.js           TED 20 句 + 香港演讲 11 句（两套真实公开语料）
│   └── ted-full-talk.js       TED 全篇逐字稿（用于词频统计）
├── src/
│   ├── main.js                hash 路由与视图切换（兼容旧 #/pitch → #/research）
│   ├── core/                  matcher.js（术语匹配）、timeline.js（时间轴状态）、
│   │                          context.js（滚动上下文消歧）、hotwords.js（热词表）、
│   │                          schema.js（统一转写 Schema 与模拟延迟常量）、
│   │                          personalization.js（风格预设 / 语料解析 / 说话者画像 / 改写载荷）
│   ├── engines/               playback.js（音频 / 虚拟时钟回退、音量）、speech.js（Web Speech API 适配）
│   └── ui/                    live / glossary / corpus / research / term-detail / personalize / helpers
├── styles/                    tokens / base / app / pages
├── scripts/                   serve.mjs（本地服务器 / 翻译与改写代理）、build-exports.mjs、translate-providers.mjs、llm-rewrite.mjs
├── exports/                   可复用的 CSV / JSON 数据 + transcript-schema.json + hotwords.txt/.json
├── docs/                      演示与面试资料、个性化、麦克风朗读稿、标注规范、数据集与伦理、研究评估与实验设计
└── tests/                     matcher / timeline / context / schema / data / eval-cai / docs / i18n / translate-providers / personalization / llm-rewrite 测试
```

## 文档

- [docs/demo-and-interview.md](docs/demo-and-interview.md)：面试任务六项完成标准对照、任务示例术语、90 秒演示视频脚本、面试官常见问题与回答、演示前检查清单、真实麦克风实测与 `eval:cai` 评测步骤。
- [docs/personalization.md](docs/personalization.md)：个性化翻译说明（商务 / 学术 / 生活风格、个人语料格式、语速与表达适配、大模型配置、隐私与边界）。
- [docs/mic-test-sentences.txt](docs/mic-test-sentences.txt)：真实麦克风朗读稿（5 句），配合 `npm run eval:cai -- --ref` 做真实转写评测。
- [docs/validation-status.md](docs/validation-status.md)：验证状态与已知边界（评审对照表：已有 / 尚无 / 如何补上真实 ASR、热词增益、口音、候选词、LegCo 场景、版本漂移与信息密度）。
- [docs/annotation-spec.md](docs/annotation-spec.md)：时间戳、句级对齐、术语标签、难度 1–5 锚点、说话人信息、质控与评分 rubric。
- [docs/datasets-and-ethics.md](docs/datasets-and-ethics.md)：公开数据集选型、TED 与香港政府材料版权、香港 PDPO、知情同意、匿名化与麦克风隐私边界。
- [docs/research-design.md](docs/research-design.md)：研究评估与实验设计（被试、2 × 4 混合设计、条件与指标、流程、分析计划、VibeVoice 工程路线、边界）。

## 版权、伦理与边界

- **TED 语料**：TED 2023 Sal Khan 演讲 0:00–2:10 节选，仅作非商业演示并署名、链接 [TED 原页面](https://www.ted.com/talks/sal_khan_how_ai_could_save_not_destroy_education)。TED 演讲通常以 CC BY-NC-ND 4.0 发布；公开或商用前请复核 TED 官方条款。本项目不主张对原音频与逐字稿的任何权利。
- **香港语料**：香港特区政府 2026 国际院士香港论坛行政长官英文视频致辞节选，仅作非商业演示并署名、链接政府新闻稿原页面；版权归香港特区政府所有，不主张任何权利，公开或商用前须复核 ISD webcast 条款。
- **术语与译文**：演示级整理，尚未经领域专家与粤语母语审校；候选扩展词条（32 条）尚未在真实语料中出现；词频只代表演示语料，不代表大规模语料统计。
- **香港场景的性质**：是真实官方英文**视频致辞节选**，不是 LegCo 会议或政府记者会问答；真实 LegCo / 记者会 Q&A 与口译输出语料仍是后续研究试点的内容。
- **研究评估**：是待执行的实验设计，**尚无真实被试、眼动、量表或访谈数据**；实验版需要的条件随机化、隐藏模式标签与可导出事件日志尚未实现。
- **真实 ASR 与 VibeVoice**：原型没有训练或接入 ASR 模型，也没有接入 VibeVoice；页面中的「模拟实时 · 转写 1.2s · 提示 0.3s」是固定延迟的演示管线，不是真实 ASR 延迟测量。热词表已导出但**尚未真正注入 ASR 解码**；统一 Schema 中的时间戳来自官方逐字稿 / ASR 辅助对齐，不是模型实时输出的时间戳；「上下文依据」是基于滚动窗口的规则消歧，不是大模型推理。
- **麦克风模式**：Chrome / Edge 的 Web Speech API 会把音频发送至浏览器厂商的识别服务，**不得用于涉密或未获同意的会议**；每句确认后的英文或中文转写还会经本机服务器 `/api/translate` 发送给在线翻译服务（Google 公开翻译端点或 MyMemory）以生成参考译文（英→中或中→英），同样只适合公开 / 已获同意的内容；生产环境应替换为本地 / 专属 ASR 与本地翻译模型。翻译不可用时仍可正常识别并显示术语卡片。
- **个性化与模型改写**：上传语料只在浏览器本地解析并保存在 `localStorage`，原文件不上传；启用个性化改写时，本机服务器会把当前句、基础译文、风格 / 个人偏好、与当前句相关的术语 / 句对 / 风格样本及说话者画像发送给配置的大模型接口。API Key 只从本机环境变量或项目目录外的 `~/.termpilot-llm.json` 读取，不进入浏览器、不写入仓库、不进入提交压缩包；未配置模型时保留基础译文。语速与表达为基于识别事件耗时的启发式估算，不是声学测量；请勿对涉密内容启用个性化改写或上传敏感语料。
- **原型没有做的**：没有真实 LegCo / 记者会问答录音；没有可报告的粤语 ASR 或口译评测成绩；没有上传或保存用户录音。

更完整的清单见 [docs/datasets-and-ethics.md](docs/datasets-and-ethics.md) 与 [docs/research-design.md](docs/research-design.md)。

## 验证记录

以下验证在 2026-12-19 完成：

- `npm test`：**62 项全部通过**（匹配器 9 项、时间轴 8 项、滚动上下文 6 项、热词与 Schema 2 项、数据完整性与导出一致性 10 项、CAI 评测 4 项、文档 / 截图漂移守护 4 项、界面双语 2 项、翻译上游 4 项、个性化核心 8 项、大模型改写 5 项）。
- 个性化翻译（`pz-probe.mjs`，Playwright + 模拟 SpeechRecognition + 真实本机 `/api/translate` + 本地模拟 OpenAI 兼容模型）：
  - 未配置模型：弹窗显示 `Not configured`，选择商务风格、填写偏好、上传 TSV 语料（1 句对 + 2 术语）后刷新仍保留；实时麦克风译文保留基础译文并显示 `Model not configured · showing base translation`，导出 JSON 含 `personalization.style=business`、`finals[0].rewrite_state=unconfigured`、`base_translation` 与 `speaker_profile`。
  - 配置模拟模型（`mock-style` / `openai`）：个性化弹窗显示 `Configured`；说英文后基础译文被替换为模拟模型的商务改写，句旁显示 `Business` 标签；捕获的模型请求包含 `Occasion style: business`、个人偏好、语料术语 `generative AI → 生成式 AI` / `guardrail → 护栏`、句对示例，以及 `estimated speaking rate: 206 words/min (fast)` 与正式表达适配指令。
  - 失败重试：拦截 `/api/rewrite` 后显示 `Personalization unavailable` 与 Retry，恢复后重试成功；在弹窗内切换到学术风格后下一句立即使用学术改写；导出 JSON 记录三句的 `rewrite_state: done`、各自 `style`、`base_translation`、`translation` 与 `speaker_profile`（3 句、fast）。
  - 英文 / 繁體界面审计（`pz-i18n-audit.mjs`）：个性化弹窗及说话者画像英文缺失 0，繁體简体残留 0；`curl GET /api/llm-status`、未配置 `/api/rewrite` 返回 HTTP 503 `LLM_NOT_CONFIGURED` 均验证；`llm-rewrite` 单测覆盖 OpenAI 兼容与 Anthropic 两种协议、端点拼接与错误处理。真实第三方模型 API 仍需你配置自己的密钥后验证一次。
- 界面双语（`e2e-i18n.mjs`，Playwright + Chromium）：默认 `html lang=en`、导航为 Live Interpreting / Glossary / Corpus & Annotation / Research & Evaluation，标题 `Live Interpreting · TermPilot Copilot`；按钮 Start Listening / Focus Mode、提示模式 Compact / Standard / Detailed、术语卡标签 Current Term / Mandarin / Cantonese (HK) / Context Basis / Full form 均为英文；切到 繁體 后导航为 實時同傳 / 術語庫 / 語料與標註 / 研究評估、标题 `實時同傳 · TermPilot 同傳術語副駕`、卡片标签 當前術語 / 普通話 / 粵語（香港）/ 上下文依據 / 完整形式，刷新后保持 繁體 选择；术语译名与中文参考译文数据两种语言下保持原样；英文审计脚本（`i18n-audit.mjs` / `i18n-mic-audit.mjs`）在全部页面与麦克风模式下未发现遗漏的界面中文（仅 tooltip 中保留的数据译名中文属预期）；繁體审计（`i18n-hant-audit.mjs`）简体界面残留 0；移动端 390×844 四个页面无横向溢出，语言切换按钮可见，两个场景英文标签在视口内正常显示。
- `npm run check:exports`：通过；84 条术语 = 52 条有语料实证 + 32 条候选扩展；TED 20 句 / 130.5 秒 / 24 次命中 / 15 个不同术语；香港政府演讲 11 句 / 113.2 秒 / 21 次命中 / 16 个不同术语；热词列表 84 条术语 → 196 个热词（缩写 16、多词 118）；`exports/transcript-schema.json`、`exports/hotwords.txt`、`exports/hotwords.json` 均由脚本生成且与源数据一致。
- `curl` 复核：政府新闻稿 `sourceUrl` 返回 HTTP 200，页面标题为 “Speech by CE at 2026 International Academicians Hong Kong Forum (English only) (with video)”；ISD webcast 视频页返回 HTTP 200。
- `afinfo`：TED 音频 130.51 秒（AAC 2ch）、香港演讲音频 113.20 秒（AAC 1ch），均可解码。
- 香港演讲音频：faster-whisper（base.en）词级时间戳与官方逐字稿锚点对齐；对最终节选重新转写抽查，首句 “Hong Kong is taking forward…” 与末句 “…very much included.” 均与文本一致。
- 上下文消歧（单测 + 页面）：香港 h02 AIRDI 为「完整形式」；h03 `AI+` 为「前文呼应」并指回前 2 句（h01）的 `National AI+ Initiative`；h03 `R&D` 指回前 1 句（h02）的 `Research and Development`；TED t14 `1-to-1` 指回 t13；t11 `2 sigma` 指回 t10 的 `2 sigma problem`；h08 `AI` 通过前 1 句同领域术语（生成式 AI）确认；合成用例中 `code` 在无编程语境时标记「待复核」，有 `computer` 语境时判为「上下文词义」。
- 任务示例句（单测）：三句示例句分别命中 `natural-language-processing` + `neural-network` + `machine-translation`、`artificial-intelligence` + `healthcare`、`machine-learning` + `diagnosis`；`healthcare` 因香港演讲 h04 出现 1 次为实证词条，其余 7 条新术语为候选扩展；`docs/mic-test-sentences.txt` 的 5 句朗读稿经 `--ref` 模式评测可命中 10 个术语。
- Playwright + Chromium（装在临时目录，不是项目依赖）v5 端到端检查全部通过：
  - 桌面 `1440×900` 与 `1920×1080`：实时同传页 `scrollHeight <= innerHeight`、播放条与译员 Profile 栏完整落在视口内；热词标记、提示延迟胶囊、两个场景标签均未造成溢出；空状态无大块下方空白。
  - 播放 / 暂停 / 继续 / 重新播放时顶部播放按钮、底部主按钮与状态 pill 一致；开场延迟占位「正在接收音频流…」出现；播放中 DOM 字幕等于音频时间 −1.2s 的状态；暂停后字幕立即追平到当前音频时间；恢复播放不回退；倍速、`←/→`、`R`、`T`、`1`–`4` 快捷键正常。
  - 香港场景显示「香港特别行政区行政长官李家超（John Lee）」、政府新闻处新闻稿链接（info.gov.hk，2026-04-14）与 ISD webcast 视频链接，均带 `target="_blank" rel="noopener noreferrer"`；香港小结统计为 `21 / 16 / 100% / 300 ms`。
  - 长术语 AIRDI：`13.2s` 时完整名称尚未揭示已出现 `.is-partial` 高亮并指向完整术语；右栏卡片缩写 26px > 英文全称 17.5px，全称 2 行截断且 `title` 保留全文，字号小于短术语 `personal tutor`（30px）；点左侧高亮可固定，点卡片 /「定位原文」触发对应句子 `.is-linked` 与 token 闪烁并约 2.3 秒后消退。
  - 提示模式三档：简洁隐藏定义 / 变体 / 前瞻 / 例句 / 上下文依据并限制历史 3 条；标准显示定义、上下文依据与前瞻；详细增加例句与完整历史；Profile 文案同步（简洁提示 / 标准提示 / 详细提示）。
  - v4 功能：界面显示「热词注入 84 条 · 196 词形」；卡片显示「提示延迟 300 ms」与「上下文依据」（AIRDI 完整形式、AI+ 前文呼应、R&D 前文呼应均核对）；每句 DOM 带 `segmentId` / `speaker` / `startMs` / `endMs` / `termIds`；TED 小结四项统计为 24 / 15 / 100% / 300 ms，点击「下载本场 JSON（Who / When / What）」得到 `termpilot.transcript.v1`、20 句、24 条术语记录；语料与标注页「统一转写 Schema 与热词导出」区块与三个下载链接完整。
  - v5 新功能：顶部按钮为「开始聆听 / 停止聆听」；场景标签为 TED 与香港两套真实语料；术语库 84 行、统计 84 / 52 / 32、领域筛选 生成式 AI 10 / 语言技术 6 / 医疗健康 2 / 仅演示音频 30；语料与标注页显示 2 个真实语料标签。
  - 术语库、语料与标注、研究评估三页内容与旧 `#/pitch` 兼容跳转；`#researchTryHk` 跳回实时同传并选中香港场景；研究评估页包含被试、四条件、NASA-TLX、SUS、眼动、访谈、VibeVoice 九项技术点、CAI 指标（术语召回率 / 提示延迟 / 提示采纳率 / tcpWER / DER）、「不照搬的地方」并标明「尚未接入」。
  - 移动端 `390×844`：四个页面均无横向溢出；固定播放条完整可见；两个场景标签在同一行且不溢出；热词标记在窄屏显示为「热词 84 条」；香港音频在移动视口可播放；提示模式切换与术语库弹窗正常。
  - 麦克风探针：不支持 Web Speech API 时按钮显示 `is-unsupported` 样式并保持「开始聆听」；模拟识别事件下按钮切换为「停止聆听」，底部状态条从「识别状态：聆听中 · 已识别术语：0 个（0 次）」更新到 2 个（2 次）与 4 个（4 次），停止后恢复「开始聆听」；点击「导出本场 JSON」下载 `termpilot.mic-session.v1`（含 `finals[]`、`first_result_ms`、`terms[].ui_latency_ms`）；音量探针回归通过；桌面与移动端控制台无报错、无失败请求。
  - v6 新功能（专注演示与配置漂移收口）：`#focusBtn` / `F` 切换后 `#view-live.is-focus` 生效——提示模式自动切到「简洁」，隐藏前瞻 / 历史 / 最近术语 / Profile / 快捷键 / 热词标记 / 面板标签，卡片只留缩写 / 英文 + 普通话 + 粤语 + 定位 / 完整词条；再点一次或按 `F` 恢复原提示模式（标准）与全部控件。`scripts/serve.mjs` 所有响应改为 `Cache-Control: no-store`，避免浏览器缓存旧界面；`tests/docs.test.mjs` 守护导航名（实时同传 / 术语库 / 语料与标注 / 研究评估）、禁止旧名称与旧词条数、核对 README / 文档数字（84 / 52 / 32 / 196 / 24 次 / 21 次 / 31 句）与 `docs/screenshots/` 10 张截图（English 默认、繁體页面、个性化设置、自动翻译示例、移动端）存在并被 README 引用。
  - CAI 评测工具：`scripts/eval-cai.mjs`（`npm run eval:cai`）4 项单测通过；用人工构造的 mic-session JSON 与 `docs/mic-test-sentences.txt`（`--ref`）及真实语料场景（`--scenario`）跑通 CLI，输出 `first_result_ms`、`avg_ui_latency_ms`、WER（替换 / 删除 / 插入）与术语召回 / 精确率 / 漏检 / 多检出；真实 Chrome / Edge 麦克风读数仍待按 [docs/demo-and-interview.md](docs/demo-and-interview.md) 第 6 节实测。
- **未实测**：真实麦克风语音识别准确率（本机只有 Safari，Chromium 中用的是模拟识别事件，不是真实语音）；Chrome / Edge 真实麦克风、口音与中英混说的 WER / 术语召回；tcpWER、说话人分离（Web Speech API 不提供词级时间戳与说话人）；热词注入前后的增益；Firefox / Safari 的麦克风行为；任何真实 LegCo / 记者会语料上的效果；真实被试或眼动数据（实验尚未开展）。逐项状态与补测路径见 [docs/validation-status.md](docs/validation-status.md)，真实麦克风实测步骤见 [docs/demo-and-interview.md](docs/demo-and-interview.md) 第 6 节。

## 后续建议

1. 邀请 AI 教育领域审校与粤语母语审校逐条复核 84 条术语，优先核实 32 条候选扩展词条（含语言技术 / 医疗健康扩展词条），再扩充到 150–300 条香港制度 / 领域词。
2. 按 [docs/research-design.md](docs/research-design.md) 的路线，先补实验版所需的四条件随机化、隐藏模式标签与本地事件日志，做 8–10 人 pilot，再用 2 小时公开立法会 / 政府记者会 Q&A 片段扩充粤语 / 香港本地语料。
3. 若走向真实 ASR，先按 VibeVoice 的技术点（增量流式、热词注入、结构化输出、长上下文、端侧量化）做离线对比评估，再决定是否接入：用 `exports/hotwords.txt` 对比注入前后的术语召回与误识率，用 `exports/transcript-schema.json` 对齐输出并计算 CAI 指标（术语召回率 / 精确率、提示延迟、误报率、WER、提示采纳率），同时把麦克风链路替换为本地 ASR 或可签署数据处理协议的服务。
