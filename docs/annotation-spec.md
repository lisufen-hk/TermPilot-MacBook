# TermPilot 标注规范（v0.1）

适用范围：TermPilot 演示语料（TED 2023 Sal Khan 节选与香港特区政府 2026 国际院士香港论坛行政长官英文演讲节选）以及后续扩展的粤语 / 香港本地会议语料。v0.1 为演示级规范，正式建库前应由研究负责人、领域专家与粤语母语审校共同定稿。

当前 `data/scenarios.js` 中的两套演示场景均为真实公开节选（`kind: real-excerpt`）；`simulation` 枚举值保留给未来可能加入的合成示例，不进入标注语料、实证词频、平行语料表或导出文件。

## 1. 数据单元

- **场景（scenario）**：一次演讲节选或一场会议节选，拥有统一的来源、许可、说话人与时长元数据。
- **句级片段（segment）**：最小对齐与标注单位。英文原文、中文参考译文、起止时间、说话人、难度与术语标签都挂在句级片段上。
- **术语（term）**：术语库中的一条记录，以稳定的 `term_id` 标识，包含英文、缩写、变体、普通话译名、粤语（香港）译名、定义、例句、来源、频次与难度。

导出文件对应关系：

| 文件 | 内容 |
| --- | --- |
| `exports/glossary.json` / `.csv` | 术语库全量（84 条：52 条有语料实证 + 32 条候选扩展） |
| `exports/ted-excerpt-parallel.json` / `.csv` | TED 节选 20 句平行语料与术语标签 |
| `exports/hk-ai-education-forum-parallel.json` / `.csv` | 香港政府演讲节选 11 句平行语料与术语标签 |
| `exports/transcript-schema.json` | 统一转写 Schema（`termpilot.transcript.v1`，Who / When / What）：两段语料共 31 句与全部术语命中，含 `context`（上下文依据）与 `prompt_latency_ms` |
| `exports/hotwords.txt` / `hotwords.json` | 热词表：84 条术语展开为 196 个热词形（英文全称、缩写、变体），供 ASR hotwords / initial_prompt 使用 |

## 2. 字段规范

### 2.1 场景级字段

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | string | 是 | 场景 ID，如 `ted-ai-education`、`hk-ai-education-forum` |
| `kind` | enum | 是 | `real-excerpt`（真实公开节选）或 `simulation`（模拟示例文本；当前两套场景均为 `real-excerpt`；若未来加入 `simulation` 场景，它不计入实证词频与真实语料导出） |
| `region` | string | 否 | `hk` 表示香港本地场景；缺省为国际 / TED |
| `title` / `titleEn` | string | 是 | 中文 / 英文标题 |
| `speaker` | string | 是 | 主要说话人或说话人组 |
| `sourceUrl` | string \| null | 真实语料必填 | 原始页面链接 |
| `license` | string | 是 | 许可与使用边界的人读说明 |
| `notice` | string | 是 | 页面展示的来源 / 模拟声明 |
| `duration` | number | 是 | 场景时长（秒） |
| `language` | string | 是 | 源语（本原型均为 `en`） |

### 2.2 句级字段

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | string | 是 | 句级唯一 ID，例如 `t05`、`h10` |
| `start` / `end` | number | 是 | 句级起止秒；JSON 导出同时给 `startMs` / `endMs` |
| `speaker` / `speakerRole` | string | 是 | 说话人显示名与角色；模拟数据须含「模拟」字样，公开演讲按公开身份署名 |
| `en` | string | 是 | 英文原文，保留口语原话，仅规范标点与大小写 |
| `zh` | string | 是 | 普通话参考译文（简体） |
| `difficulty` | integer 1–5 | 是 | 句级难度 |
| `termTags` | array | 是 | `{termId, en, zhMandarin, zhCantonese, time}`；无术语时为空数组 |

### 2.3 术语字段

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | string | 是 | kebab-case 稳定标识 |
| `domain` | enum | 是 | 生成式 AI / 教育通用 / 教育技术 / 学习科学 / 治理与伦理 / 香港场景 / 语言技术 / 医疗健康 |
| `en` | string | 是 | 英文术语 |
| `abbr` | string | 是 | 缩写，无则空字符串 |
| `variants` | string[] | 是 | 英文变体、复数、缩写拼写 |
| `zhMandarin` | string | 是 | 普通话译名（简体） |
| `zhCantonese` | string | 是 | 粤语（香港）译名（繁体书面语） |
| `yueNote` | string | 否 | 粤语口语用法说明，如直接说英文、口语与书面语差异 |
| `definition` | string | 是 | 中文定义 |
| `exampleEn` / `exampleZh` | string | 是 | 例句与中文翻译 |
| `source` | string | 是 | 语料来源；候选扩展词条固定为「候选扩展词条（待真实语料验证）」 |
| `freq` / `freqTed` / `freqHk` | integer | 自动 | 演示语料出现次数（TED 全篇 + 香港演讲节选，最长非重叠匹配）；候选词条为 0 |
| `inClip` | boolean | 自动 | 是否出现在 TED 2 分 10 秒节选 |
| `inHkExcerpt` | boolean | 自动 | 是否出现在香港政府演讲 1 分 53 秒节选 |
| `inExcerpt` | boolean | 自动 | 是否出现在任一演示音频节选 |
| `attested` / `candidate` | boolean | 自动 | 是否有演示语料实证（`freq > 0`） / 是否为候选扩展词条（`freq = 0`） |
| `difficulty` | integer 1–5 | 是 | 术语难度 |

### 2.4 统一转写 Schema（`termpilot.transcript.v1`）

导出文件 `exports/transcript-schema.json`、实时同传页每句 DOM（`data-segment-id`、`data-speaker`、`data-start-ms`、`data-end-ms`、`data-term-ids`）与本场 JSON 下载共用同一结构：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `scenario` | object | 场景元数据：`id`、`duration_ms`、`audio`、`source_url`、`video_url`、`published_date`、`license` 等 |
| `participants[]` | array | `{id, name, role}`；句级通过 `speaker_id` 关联 |
| `segments[].id` | string | 句级 ID（如 `h02`） |
| `segments[].speaker` / `speaker_id` / `speaker_role` | string | Who：说话人显示名、参与者 ID、角色 |
| `segments[].start_ms` / `end_ms` | integer | When：句级起止毫秒，单调、不重叠 |
| `segments[].text` / `zh_reference` | string | What：英文原文与中文参考译文 |
| `segments[].difficulty` | integer 1–5 | 句级难度 |
| `segments[].terms[].term_id` / `surface` | string | 命中术语的稳定 ID 与原文表面形式 |
| `segments[].terms[].start_ms` / `end_ms` | integer | 术语级毫秒起止（基于词位置比例） |
| `segments[].terms[].prompt_latency_ms` | integer | 术语出现 → 卡片弹出的延迟；模拟管线固定 `300` ms |
| `segments[].terms[].context` | object | 滚动上下文消歧依据：`kind`（`full-form` / `coref-same` / `coref-prev` / `coref-next` / `keyword-context` / `domain-context` / `ambiguous` / `literal`）、`label`、`confidence`（`high` / `medium` / `low`）、`detail`、`evidence[]` |

> 上下文依据由 `src/core/context.js` 用「前 2 句 / 后 1 句」滚动窗口生成，只解释命中、不增删命中。所有命中均由 `npm run check:exports` 校验导出是否为最新。

## 3. 时间戳

1. 句级起止以毫秒为权威单位；页面用秒显示，JSON 同时导出 `start` / `end`（秒，浮点）与 `startMs` / `endMs`（整数）。
2. 真实语料以官方时间轴 / 官方逐字稿为初值，再由标注员对照音频校正；正式语料目标边界误差 ≤ 100 ms。
3. 本原型的香港政府演讲节选（官方逐字稿无时间轴）使用 faster-whisper 词级时间戳 + 官方逐字稿锚点对齐并抽查，属于**演示级对齐（约 ±0.2–0.3 秒）**，不等同于逐句人工听审的正式语料标准；正式入库前须人工听审复核。
4. 同一场景内句子必须**单调、不重叠、不超出音频时长**；允许句间留白，不强行把句子拉长填满空隙。
5. 停顿超过 1.5 秒可在扩展字段记录 `pauseAfterMs`；本原型暂未导出该字段。
6. 长句切分点优先选自然停顿或语气转折；切分后前句 `end` 等于后句 `start`，两段译文分别对应各自英文（例如香港演讲 h03/h04、h10/h11 在逗号处切分）。

## 4. 句级切分与对齐

- 以**一个完整语义句**为单位，英文与中文参考译文一一对应，不合并不同说话人。
- 保留讲者原话，不替讲者纠语法；可清理口误造成的标点混乱，但不得删改实词。TED 节选中的 `personal 1-to-1 to tutoring` 等口语原话按原样保留。
- 明显的口语片段（如 `Yes.` 后接新句）可保留在同一段内，译文用句号分开。
- 中文参考译文以「准确、完整、自然」为目标，使用规范书面语，不作为跟会时的提词；跟会界面只在句子结束后显示参考译文。
- 并列结构与专名：首次出现可用「中文（English）」形式，如「Khanmigo」「ChatGPT（对话式人工智能助手）」，避免读者误解。

## 5. 术语标注

### 5.1 自动初标

`src/core/matcher.js` 为唯一匹配实现，规则如下：

1. 别名来源：每条术语的 `en`、`abbr`、`variants` 去重合并。
2. 归一化：转小写；弯引号转直引号；连字符与各类破折号转空格；不间断空格转普通空格。归一化只做等长替换，保证匹配下标能回切原文。
3. 边界：别名前后不得紧邻 `[a-z0-9]`，避免 `AI` 命中 `said` / `trained`、`TA` 命中 `data`。
4. 最长非重叠优先：按起点升序、同起点时长降序贪心接受；`personal tutor` 优先于 `tutor`，`1-to-1 to tutoring` 优先于 `1-to-1`，`Panel on Education` 与 `Education Bureau` 优先于 `education`。
5. 同一术语不得作为两条词条的别名（`createMatcher` 会抛错）；同一条术语内部的重复别名静默去重。
6. 句级术语标签（`term_tags`）同一句内同一术语只记**首次出现**；界面行内高亮保留全部出现位置。

### 5.2 人工复核清单

- 缩写是否应展开或保留（如 TED 原文的 `AI` 与 `artificial intelligence` 映射到同一 `artificial-intelligence`）。
- 多义词是否误标：`scale`、`code`、`prompt` 等泛用词须结合语境判断，必要时只在明确领域用法时纳入。
- 跨句指代与省略：自动初标只标显性词面；若上下文出现明显术语省略，在扩展字段 `implicitTerms` 记录，不直接改写 `term_tags`。
- 中英夹杂：粤语语料中如「呢個 framework 要跟 PDPO」，应同时标出 `PDPO` 等显性术语；口语变体记入 `variants` 或 `yueNote`。
- 新术语先入术语库、再重跑 `npm run build:exports`，不要手改 `data/glossary-stats.js` 或导出文件。
- **候选扩展词条**：尚未在演示语料出现的香港制度 / 粤语词条（如 LegCo、PDPO、code-switching）保留在术语库中，但必须 `freq = 0`、`candidate = true`、`source` 使用统一的候选标签，不得计入「有语料实证」。当候选词条在新增语料中被命中且 `freq > 0` 时，须人工更新其 `source` 与例句，再重新生成导出。

## 6. 难度评级（1–5）

难度既用于术语与句级难度，也用于抽样与评测分层。标注员按「术语密度 + 句法复杂度 + 数字 / 文化负载」综合判断。

| 等级 | 标签 | 判断标准 | 语料示例 |
| --- | --- | --- | --- |
| 1 | 基础 | 日常高频词，短句，无或仅 1 个基础术语 | t03 `They're not going to learn.` |
| 2 | 进阶 | 1–2 个领域词或一个基础概念，句法常规 | t01、t04、t15、t16 |
| 3 | 较难 | 多个术语或长句、从句嵌套，需要一定背景知识 | t05、t07、t08、t19；h01、h04、h06、h11 |
| 4 | 高难 | 术语密集，含统计、制度、长机构名或数字关系 | t10–t14、t17、t20；h02、h03、h05、h07、h09（AIRDI / InnoHK / HKGAI / HKChat、35% 与公帑资助大学等） |
| 5 | 极高 | 高密度术语 + 长机构 / 政策专名 + 复杂修饰，容错低 | h10（Hong Kong Future Talents Scholarship Scheme for Advanced Studies 等长专名 + 从句） |

标注流程：两名标注员独立评级；分歧 1 级协商，分歧 ≥ 2 级交第三人仲裁并记录理由。

## 7. 说话人信息

- 公开演讲：按公开身份署名（`Sal Khan` / 演讲者；`John Lee（李家超）` / 香港特别行政区行政长官）。
- 非公开会议：一律去标识，使用 `SPK01` 等代码，映射表与语料分开保存并限制访问；转写中的姓名、学校名、职位等同步替换。
- 模拟场景（仅在未来使用）：`speaker` 必须含「模拟」字样，场景 `kind = simulation`，`notice` 写明「非真实会议记录，人物与发言均为虚构」。
- 真实与模拟语料分区存放、不得混合训练或混合发布。

## 8. 质控流程

1. **试标**：首批 15–20 句由全体标注员独立完成，集中校准时间戳、切分、术语边界与难度分歧。
2. **双标子集**：随机抽取 20% 句子由两人独立完成；计算难度评级与术语标签的 Cohen's κ，建议阈值 **κ ≥ 0.75**。
3. **全量复核**：其余句子单人完成 + 第二人抽检 10%。
4. **错误分类统计**：时间戳边界错误（正式语料 > 100 ms；本原型香港演讲节选按演示级 ±200–300 ms 单独说明）、译文忠实度错误、术语标签错误（漏标 / 误标 / 边界）分开报告。
5. **验收门槛（建议）**：时间戳抽检错误率 ≤ 5%；术语标签抽检 F1 ≥ 0.95；译文双评均分 ≥ 4.0 / 5。
6. **版本管理**：每次发布记录术语库版本、语料版本、规范版本与变更说明；`data/glossary-stats.js` 与 `exports/` 由脚本重新生成。

## 9. 译员表现评分 rubric（建议 v0）

用于评估同传输出（对照源语转写与中文参考译文），也可用于比较「有 / 无术语提示」的对照实验。

| 维度 | 权重 | 5 分 · 优秀 | 3 分 · 合格 | 1 分 · 待改进 |
| --- | --- | --- | --- | --- |
| 术语准确性 | 30% | 关键术语译名准确、前后一致，符合领域与香港本地用法 | 主要术语正确，偶有不一致或不够地道 | 关键术语误译、漏译或同术语前后矛盾 |
| 完整度 | 25% | 信息点完整，无实质遗漏或无故增译 | 漏掉次要信息，核心意思保留 | 明显漏译、错译，影响理解 |
| 流畅与衔接 | 20% | 目标语自然，逻辑衔接顺畅，几乎无口头语 | 基本流畅，有停顿或自我修正但不妨碍理解 | 频繁卡顿、句子破碎，难以跟上 |
| 时滞与同步 | 15% | 跟上源语节奏，听说时差（EVS）稳定，建议 ≤ 3–4 秒 | 偶有落后但能在数秒内追回 | 长时间落后或大面积丢失 |
| 粤语 / 香港本地化 | 10% | 香港术语、口语表达与中英夹杂处理自然 | 基本符合香港用法，少量表达偏书面或普通话化 | 直接照搬普通话或内地用语，不符合香港语境 |

计分方式：

- 总分 = Σ（维度得分 × 权重），满分 5 分。
- 建议两名评分员独立打分后取平均；同一维度分歧 > 1 分先协商，仍不一致交第三名资深译员仲裁。
- 术语准确性可另设客观计数：关键术语命中率 = 正确译出的关键术语数 ÷ 应译关键术语数；与整体 rubric 一起报告。
- 权重为演示建议，可按研究目标（如更看重时滞或本地化）调整，但须在实验前固定并公开。

## 10. 相关文件

- 术语匹配实现：`src/core/matcher.js`
- 时间轴与命中计算：`src/core/timeline.js`
- 滚动上下文消歧：`src/core/context.js`
- 统一转写 Schema：`src/core/schema.js`（`termpilot.transcript.v1`、模拟延迟常量）
- 热词表导出：`src/core/hotwords.js`
- 数据源：`data/glossary.js`、`data/scenarios.js`
- 统计与导出：`scripts/build-exports.mjs`
- 数据测试：`tests/matcher.test.mjs`、`tests/timeline.test.mjs`、`tests/context.test.mjs`、`tests/schema.test.mjs`、`tests/data.test.mjs`
