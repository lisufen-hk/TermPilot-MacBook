# 个性化翻译：场合风格、个人语料与说话者适配

TermPilot 的实时麦克风参考译文支持个性化改写：先由本机 `/api/translate` 给出基础译文，再由可选的大模型接口按场合风格、个人语料和说话者语速 / 表达润色。未配置模型或调用失败时自动保留基础译文。

## 1. 在界面上怎么用

1. 打开首页，点击顶部工具栏的 **个性化 / Personalize**。
2. **场合风格**：选择 标准 / 商务 / 学术 / 生活（也可填写「个人偏好」，例如「偏好短句、多用主动语态、保留英文缩写」）。
3. **个人语料库**：点击「选择语料文件」上传 `.txt` / `.md` / `.csv` / `.tsv` / `.json`；解析完成后会显示文件、术语、句对、文本行数量和前几条示例。
4. **根据说话者语速与表达自动微调当前风格**：默认开启；在实时麦克风模式下，每说完一句就会更新说话者画像（语速、表达正式度、平均句长、口头语次数）并在弹窗里显示微调说明。
5. 关闭弹窗后开始实时麦克风。译文成功后会自动调用 `/api/rewrite`；完成后在译文旁显示风格标签（如 `商务`），失败时显示「个性化暂不可用」与「重试」。
6. 设置保存在当前浏览器的 `localStorage`（键 `termpilot.personalization.v1`）；导出的 `mic-session` JSON 会记录 `personalization`、`speaker_profile`，以及每句的 `base_translation`、`translation`、`style`、`rewrite_state`。

## 2. 配置大模型（必须）

大模型配置只在本机 Node 服务器读取；API Key **不会返回浏览器**，也不会写入项目文件或提交到 Git / 压缩包。支持两种协议：

- `openai`（默认）：OpenAI 兼容 `/chat/completions`，如 DeepSeek、OpenAI、硅基流动等。
- `anthropic`：Anthropic Messages `/v1/messages`，如 Anthropic 官方或 DeepSeek 的 Anthropic 兼容端点。

### 方式 A：终端环境变量（临时）

在项目目录运行（把 `sk-...` 换成你自己的密钥）：

```bash
cd termpilot
TERMPILOT_LLM_API_KEY='sk-...' \
TERMPILOT_LLM_BASE_URL='https://api.deepseek.com' \
TERMPILOT_LLM_MODEL='deepseek-chat' \
TERMPILOT_LLM_PROTOCOL='openai' \
npm start
```

Anthropic 兼容端点的例子：

```bash
TERMPILOT_LLM_API_KEY='sk-...' \
TERMPILOT_LLM_BASE_URL='https://api.deepseek.com/anthropic' \
TERMPILOT_LLM_MODEL='deepseek-chat' \
TERMPILOT_LLM_PROTOCOL='anthropic' \
npm start
```

### 方式 B：本地配置文件（推荐，重启后仍在）

在**项目目录之外**创建 `~/.termpilot-llm.json`（不要放进项目，也不要提交）：

```json
{
  "apiKey": "sk-你的密钥",
  "baseUrl": "https://api.deepseek.com",
  "model": "deepseek-chat",
  "protocol": "openai"
}
```

然后正常启动：

```bash
cd termpilot
npm start
```

环境变量优先于 `~/.termpilot-llm.json`；可用 `TERMPILOT_LLM_CONFIG=/path/to/file.json` 指定其他配置文件路径。默认值：`baseUrl=https://api.deepseek.com`、`model=deepseek-chat`、`protocol=openai`。修改配置后需要重启 `npm start`。

在个性化弹窗的「模型服务与隐私」里可以查看当前状态：
- 已配置：显示模型名与协议；
- 未配置：显示「未配置」，此时仍显示基础译文；如果选择了非标准风格 / 上传了语料，译文旁会标注「未配置模型 · 显示基础译文」。

可用 `GET /api/llm-status` 检查是否已配置（不返回密钥）。

## 3. 个人语料库格式

所有解析都在浏览器本地完成，文件本身不会上传；最多保留 200 条术语、150 条句对、200 行文本，单个文件上限 200 KB。

| 形式 | 示例 | 说明 |
| --- | --- | --- |
| 句对（TSV / CSV） | `source<TAB>target` 第一行表头，后面 `Artificial intelligence is changing education.<TAB>人工智能正在改变教育。` | 句子级平行示例，用于模仿语气与风格 |
| 术语（TSV / CSV / 文本） | `generative AI<TAB>生成式人工智能` 或 `generative AI = 生成式人工智能` 或 `generative AI => 生成式人工智能` | 优先采用的译法；模糊匹配当前句与基准译文，只把相关条目发给模型 |
| 句对（文本） | `原文一句 ||| 译文一句。` | 双竖线分隔 |
| 纯文本（TXT / MD） | 每行一句普通文本（`#` 开头为注释） | 只作为风格样本摘要 |
| JSON | `{"terms":[{"term":"guardrail","translation":"护栏"}],"pairs":[{"source":"...","target":"..."}],"text":"..."}` | 也支持数组形式 `[{source,target}]` 或 `[{term,translation}]` |

解析规则：带句末标点或较长的双列内容当作句对；短词条当作术语；重复条目自动去重。术语相关性与句对相关性由 `src/core/personalization.js` 的 `selectRelevantCorpus` 按当前句 / 基准译文关键词筛选。

## 4. 说话者语速与表达适配

Web Speech API 不直接提供语速和韵律，因此 TermPilot 用每句最终识别结果到达时间估算：

- **语速**：英文按词 / 分钟（wpm），中文按汉字 + 英文 / 数字词数 / 分钟（字/分）；每句耗时 = 该句临时结果首次出现到该句最终结果到达（不足 500 ms 按 500 ms，超过 30 秒按 30 秒），并对极端值做上限保护。
  - 英文：≥ 165 wpm 偏快，< 115 wpm 偏慢，其余适中；
  - 中文：≥ 260 字/分 偏快，< 170 字/分 偏慢，其余适中。
- **表达特征**：统计正式词（therefore / 因此 / 鉴于…）、口语词（gonna / 其实 / 挺…）、口头语（um / uh / 嗯 / 那个…）、英文缩写形式与平均句长；综合判断为「表达正式 / 中性 / 口语化 / 待观察」。
- **自动微调**（`speakerAdaptive` 开启时写入模型提示词，约束在所选风格内部）：
  - 语速偏快 → 译文更简洁，优先缩写与短句；
  - 语速偏慢 → 译文更完整，保留修饰与细节；
  - 表达正式 → 使用正式书面语；表达口语化 → 在所选风格内保留自然口语语气；
  - 平均句长偏长 → 适当分句，保证可读性。

说明：这是基于识别事件耗时的估算，包含停顿与浏览器端点检测延迟，不是声学语速测量；模拟场景没有麦克风样本，不参与说话者适配。每次重新点击「开始聆听」会重新统计本场画像。

## 5. 发送给模型的内容与隐私

启用个性化改写时，本机服务器 `/api/rewrite` 会把以下内容发送给配置的大模型接口：

- 当前识别句与本机基础译文；
- 场合风格、个人偏好；
- 与当前句相关的术语、至多 4 条相关句对及至多 500 字风格样本；
- 说话者画像（语速、表达、平均句长、口头语次数等）。

原始语料文件不会上传，未相关的语料条目不会发送。请不要在涉密或未获同意的内容上使用；生产环境应换成本地模型或已签署数据处理协议的服务。

## 6. 接口与回退

- `GET /api/llm-status`：`{ ok, configured, model, protocol, baseUrl }`（不含密钥）。
- `POST /api/rewrite`：接收 `source_lang`、`target_lang`、`text`、`base_translation`、`style`、`custom_instruction`、`corpus`、`speaker`；返回 `{ ok, translation, provider, model }`。
- 未配置模型时返回 HTTP 503 `LLM_NOT_CONFIGURED`；上游错误返回 HTTP 502，界面都会保留基础译文并给出重试入口。
- 提示词由 `scripts/llm-rewrite.mjs` 的 `buildRewriteMessages` 组装；上游调用由 `callLlmRewrite` 完成，支持 OpenAI 兼容与 Anthropic 两种响应格式。

## 7. 已知边界

- 个性化风格质量取决于所选模型与提示词；不同模型对「商务 / 学术 / 生活」的把握会有差异，建议用真实句子测试后再演示。
- 当前只对实时麦克风的参考译文做个性化改写；模拟场景的官方参考译文保持原样。
- 语料解析是轻量启发式，不解析 Word / PDF，也不做真正的翻译记忆精确匹配训练（未微调模型）。
- 语速与表达为启发式估算；短句样本不足以判断表达时会显示「表达待观察」。
- 自动化验证使用本地模拟的 OpenAI 兼容模型；真实第三方模型需要配置密钥并自行验证一次。
