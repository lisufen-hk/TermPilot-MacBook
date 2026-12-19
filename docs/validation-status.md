# 验证状态与已知边界（评审对照）

> 用途：回应评审对「规则 + 模拟、演示级数据、版本漂移、信息密度」的质疑。逐条说明**现在已经做到什么、还没有做什么、如何补上**，避免把演示级结果说成真实评测结论。
> 最后更新：2026-12-18。

| 评审关注点 | 当前状态（已有什么） | 还没有 / 边界 | 如何补上（收口路径） |
| --- | --- | --- | --- |
| 真实 ASR 延迟、WER / tcpWER | 已提供**真实测量工具链**：麦克风模式「导出本场 JSON」记录 `first_result_ms`（点击开始聆听 → 浏览器返回首个识别结果，含浏览器 ASR 与网络延迟）、每句 `received_ms`、术语命中 `ui_latency_ms`（界面耗时）；`npm run eval:cai -- --scenario <id> --hyp <file>` 对任意转写文件计算 WER（替换 / 删除 / 插入）与术语召回率 / 精确率 / 漏检 / 多检出 | 尚未在真实 Chrome / Edge 麦克风上采集并报告数字；tcpWER 需要带说话人与时间戳的 ASR 输出，Web Speech API 不提供，暂不计算 | 按 [demo-and-interview.md](demo-and-interview.md) 第 6 节：装 Chrome / Edge → 读固定 5 句 → 导出 JSON → 运行 `eval:cai`；重复 3–5 次取均值与范围，结果写入 README「验证记录」 |
| 热词注入增益 | 已导出 196 个热词形（`exports/hotwords.txt` / `.json`）与 84 条术语；模拟匹配直接复用同一别名表 | 尚未真正注入 ASR 解码；没有「注入前 vs 注入后」的召回 / 误识对比 | 接入 Whisper `initial_prompt` 或 VibeVoice hotwords 后，用同一朗读稿跑 `eval:cai` 对比开关热词的术语召回率与 WER |
| 词典匹配 + 规则消歧 | 词边界 + 最长非重叠 matcher；滚动窗口（前 2 句 / 后 1 句）生成上下文依据；已有 24 + 21 条真实语料命中的逐条核对与 6 项单测（含多义 `code` 的「待复核」用例） | 不是统计 / 神经消歧；没有人工标注的消歧金标准集，无法报告准确率 | 抽样 100–200 条含短别名 / 代词的句子做人工消歧标注，计算规则层精确率；再评估是否换上下文模型 |
| 跨浏览器 / 口音 / 中英混说 | Chrome / Edge 使用 Web Speech API（`en-US`、`continuous`、`interimResults`、自动续听、错误提示）；Safari 不支持时按钮虚线提示并保留模拟演示；普通话 / 粤语（香港）双译名已在术语库 | 只在 Chromium 用模拟识别事件验证过 UI 流程；真实 Chrome / Edge、港式英语口音、中英混说准确率均未测；Chrome 识别需访问 Google 语音服务（网络受限时可能 `network` 错误） | 用 Chrome / Edge 对同一朗读稿分别以美式 / 港式英语 / 中英混说朗读各 2 遍，记录 `eval:cai` 的 WER 与术语召回；对比 Edge 与 Chrome 的可用性 |
| 候选扩展词与词频 / 难度锚点 | 84 条 = 52 条实证 + 32 条候选；候选在 UI、导出与弹窗都明确标记 `candidate` / 未入演示音频；难度 1–5 有锚点说明 | 32 条候选未在真实语料出现；词频只来自 TED 全篇 + 香港节选 11 句；难度为单人演示级整理 | 新增 LegCo / 记者会片段后运行 `npm run build:exports` 自动重算词频；邀请第二标注员双评难度并报告加权 κ |
| 香港场景还原度 | 真实官方英文致辞节选（含政府新闻稿与视频来源、署名、版权说明），11 句 / 21 次命中 / 16 个术语 | 是视频致辞，不是强交互的 LegCo / 政府记者会 Q&A | 按 [research-design.md](research-design.md) 的材料计划补 2 小时公开 Q&A 片段（先做来源核验、PDPO 评估与句级对齐） |
| 文档 / 测试 / 界面漂移 | `tests/docs.test.mjs` 守护：禁止旧版导航名、旧页面名与旧词条数（65）出现在页面、脚本与文档；核对 README / docs 的术语数、热词数、命中数与数据源一致；`scripts/serve.mjs` 改为 `Cache-Control: no-store` 避免浏览器缓存旧界面；`docs/screenshots/` 为 2026-12-18 重新生成的当前版本截图 | 旧录屏 / 旧截图文件若仍在外部分享，需要替换为 `docs/screenshots/` 新图 | 每次改数据后运行 `npm test` 与 `npm run check:exports`；录屏 / 截图统一从 `docs/screenshots/` 取 |
| 信息密度（90 秒评审） | 新增 **专注演示** 按钮（快捷键 `F`）：一键切到简洁提示（只留缩写 / 英文 + 普通话 + 粤语译名 + 定位 / 完整词条），隐藏前瞻、历史、最近术语、Profile、快捷键提示、热词标记、提示模式控件与面板标签；再点或按 `F` 恢复原提示模式 | 默认视图仍保留完整功能集，方便深挖展示 | 90 秒评审先按下「专注演示」讲主线，再退出展示上下文依据、三档提示、Schema 下载等进阶功能（见 [demo-and-interview.md](demo-and-interview.md) 第 3 节） |
