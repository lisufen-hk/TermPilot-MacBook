/**
 * 研究评估页面：把原型作为实验刺激与数据采集工具，给出可执行的口译实验设计。
 */
import { GLOSSARY } from '../../data/glossary.js';
import { buildHotwords, hotwordStats } from '../core/hotwords.js';
import { PROMPT_LATENCY_MS } from '../core/schema.js';
import { $, icons } from './helpers.js';
import { activateScenario } from './live.js';

let bound = false;

function build() {
  const root = $('#view-research');
  const attested = GLOSSARY.filter((t) => t.attested).length;
  const candidate = GLOSSARY.filter((t) => t.candidate).length;
  const hw = hotwordStats(buildHotwords(GLOSSARY));
  root.innerHTML = `
    <div class="page">
      <div class="research-hero">
        <span class="page-kicker">研究评估 · 实验设计</span>
        <h1>把同传术语提示，<span class="soft">放进可检验的实验设计。</span></h1>
        <p class="lead">TermPilot 不只是演示界面，也可以作为实验刺激与交互工具：在同一段真实语料上切换「无提示 / 简洁 / 标准 / 详细」四种条件，考察<strong>可定制的术语提示</strong>如何影响英→普通话 / 粤语同传的质量、时滞与认知负荷，以及<strong>学生译员与职业译员</strong>之间的个体差异。</p>
        <div class="research-thesis">
          <b>核心假设：术语提示不是「越多越好」。我们要量化提示密度、延迟与译员认知资源之间的平衡点，并用粤语 / 香港本地会议语料提高实验的生态效度。</b>
        </div>
      </div>

      <section class="corpus-section" aria-labelledby="res-rq">
        <div class="section-heading">
          <h2 id="res-rq">研究问题与假设</h2>
          <p class="side">三个问题分别对应提示条件的主效应、剂量—反应关系与译员个体差异，可直接拆成三项分析或三篇论文。</p>
        </div>
        <div class="doc-grid">
          <div class="doc-item">
            <h3>RQ1 · 提示模式与口译质量</h3>
            <p>与无提示相比，「简洁 / 标准 / 详细」三种提示模式如何影响术语准确性、信息完整度与整体口译质量？</p>
            <p><strong>H1：</strong>简洁与标准提示显著提升术语准确性与完整度；详细提示不一定优于标准，因为额外信息会占用注意资源。</p>
          </div>
          <div class="doc-item">
            <h3>RQ2 · 提示密度、时滞与认知负荷</h3>
            <p>提示密度如何影响听说时差（EVS）、NASA-TLX 认知负荷、SUS 可用性与眼动分配（术语面板 vs 转写区的 AOI）？</p>
            <p><strong>H2：</strong>提示密度上升会提高术语命中率，但增加视觉扫描与主观负荷，质量或负荷呈倒 U 型关系；简洁模式可能在「收益 / 负荷」上最优。</p>
          </div>
          <div class="doc-item">
            <h3>RQ3 · 学生译员 vs 职业译员</h3>
            <p>两类译员在提示依赖、注视模式、提示响应利用与口译收益上是否存在差异？</p>
            <p><strong>H3：</strong>学生译员从结构化提示中获益更大；职业译员更偏好简洁、低延迟的提示，并能更快抑制无关信息。</p>
          </div>
          <div class="doc-item">
            <h3>RQ4（探索性）· 粤语 / 香港本地化</h3>
            <p>在香港政府演讲、LegCo / 记者会等本地语料中，粤语（香港）译名、缩写与中英夹杂提示是否改变译员的术语选择与本地化评分？</p>
            <p><strong>探索问题：</strong>不设单向假设，重点记录译员对「保留英文术语 vs 译成粤语」的偏好与理由。</p>
          </div>
        </div>
      </section>

      <section class="corpus-section" aria-labelledby="res-design">
        <div class="section-heading">
          <h2 id="res-design">被试与实验设计</h2>
          <p class="side">优先保证内部效度（材料匹配、顺序平衡），再用真实香港语料提升生态效度。</p>
        </div>
        <div class="doc-grid">
          <div class="doc-item">
            <h3>被试</h3>
            <ul>
              <li><strong>学生译员：</strong>口译课程高年级本科生或翻译硕士，已完成交替传译基础课程，英→普通话或英→粤语方向。</li>
              <li><strong>职业译员：</strong>累计会议口译经验 ≥ 2 年，提供自报时数；英→普通话或英→粤语均可，按主要方向分层。</li>
              <li><strong>样本量：</strong>正式实验建议每组 24–30 人（共 48–60 人）；先做 8–10 人 pilot 估计效应量与方差。</li>
              <li><strong>伦理：</strong>书面知情同意、可随时退出、录音与眼动数据匿名化；按当地标准提供时间补偿。</li>
            </ul>
          </div>
          <div class="doc-item">
            <h3>实验设计</h3>
            <ul>
              <li><strong>2 × 4 混合设计：</strong>译员类型（学生 / 职业，组间）× 提示条件（无提示 / 简洁 / 标准 / 详细，组内）。</li>
              <li><strong>顺序平衡：</strong>四个提示条件用拉丁方平衡；同一材料在每个条件下跨被试轮换，控制材料难度与顺序效应。</li>
              <li><strong>材料：</strong>4–6 段 1–2 分钟英文语料，按术语密度、句长、语速与难度匹配；当前可用 2 段真实节选（TED 2023 + 香港特区政府 2026 国际院士香港论坛演讲），后续补充 LegCo / 政府记者会 Q&A 片段。</li>
              <li><strong>对照策略：</strong>无提示条件只有转写，不显示术语面板；其余条件面板结构一致，只改变信息密度。</li>
            </ul>
          </div>
        </div>

        <div class="table-panel" style="margin-top:20px">
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr><th scope="col">条件</th><th scope="col">界面呈现</th><th scope="col">对应原型</th><th scope="col">测量目的</th></tr>
              </thead>
              <tbody>
                <tr><td>无提示（对照）</td><td>仅实时转写，无术语面板与前瞻</td><td>隐藏右栏面板</td><td>基线表现与自然负荷</td></tr>
                <tr><td>简洁提示</td><td>当前术语：缩写 / 英文 + 普通话 + 粤语（香港）+ 最近术语条</td><td>提示模式「简洁」</td><td>最低信息量下的提示收益</td></tr>
                <tr><td>标准提示</td><td>简洁内容 + 定义（两行）+ 变体 + 脚注 + 接下来 2 条前瞻</td><td>提示模式「标准」（默认）</td><td>常规同传辅助的收益 / 负荷平衡</td></tr>
                <tr><td>详细提示</td><td>标准内容 + 例句 + 完整定义与完整来源</td><td>提示模式「详细」</td><td>信息过载风险与深度复盘价值</td></tr>
              </tbody>
            </table>
          </div>
          <p class="table-caption">四种条件在原型里只差一个「提示模式」开关，便于实验脚本随机切换；实验版需再加入条件随机化、隐藏模式标签（避免被试猜测假设）与本地事件日志。</p>
        </div>
      </section>

      <section class="corpus-section" aria-labelledby="res-measures">
        <div class="section-heading">
          <h2 id="res-measures">指标与测量</h2>
          <p class="side">主观（NASA-TLX、SUS、访谈）+ 客观（rubric、时滞、眼动、日志）三角互证，避免只看「译得好不好」。</p>
        </div>
        <div class="table-panel">
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr><th scope="col">层面</th><th scope="col">指标</th><th scope="col">工具 / 计算</th><th scope="col">说明</th></tr>
              </thead>
              <tbody>
                <tr><td>口译质量</td><td>术语准确性 30% · 完整度 25% · 流畅与衔接 20% · 时滞与同步 15% · 粤语 / 香港本地化 10%</td><td>5 分制 rubric；双评 + 仲裁</td><td>与「语料与标注」页 rubric 一致；抽取 25% 双评报告 ICC</td></tr>
                <tr><td>术语表现</td><td>关键术语命中率、准确率、提示查看 / 固定次数</td><td>人工判定 + 原型事件日志</td><td>提示响应：模拟实时为 0.3s（转写延迟 1.2s）；麦克风模式取决于浏览器 ASR</td></tr>
                <tr><td>时滞与同步</td><td>EVS（听说时差）、长停顿次数</td><td>录屏 / 录音时间戳对齐</td><td>比较不同提示密度下是否「顾得上看、跟不上说」</td></tr>
                <tr><td>认知负荷</td><td>NASA-TLX 六维度：心理、生理、时间压力、表现、努力、挫败感</td><td>每个条件结束后自评</td><td>可加 1 题「提示干扰程度」作为操控检验</td></tr>
                <tr><td>可用性</td><td>SUS 总分与分项、提示模式偏好排序</td><td>全部条件结束后填写</td><td>同时记录被试对各模式的定性理由</td></tr>
                <tr><td>眼动（lab 子样本）</td><td>首次注视时间、AOI 停留时长 / 比例、回视次数、扫视切换频率</td><td>屏幕式眼动仪</td><td>AOI：当前术语卡 / 最近术语条 / 转写区 / 时间码；pilot 先确认校准可行性</td></tr>
                <tr><td>行为日志</td><td>模式切换、术语固定、定位原文、暂停 / 重播、音量操作</td><td>原型本地日志（实验版需补）</td><td>当前原型尚无可导出的持久化日志，是实验版首要改动</td></tr>
                <tr><td>访谈与回顾</td><td>信任、分心、信息过载、术语保留英文 vs 粤语偏好</td><td>半结构化访谈 15–20 分钟 + 回顾性口译报告</td><td>访谈提纲在 pilot 后定稿，双人编码</td></tr>
              </tbody>
            </table>
          </div>
          <p class="table-caption">「实时性指标」在原型中的现状：模拟实时 = 真实音频时间轴 + 1.2s 转写延迟 + 0.3s 提示延迟（用于演示流式 ASR 效果，不是真实 ASR 模型）；实时麦克风模式依赖浏览器 Web Speech API，延迟与准确率因环境而异，正式实验前需固定设备与网络。</p>
        </div>
      </section>

      <section class="corpus-section" aria-labelledby="res-procedure">
        <div class="section-heading">
          <h2 id="res-procedure">单次实验流程（约 60–75 分钟）</h2>
        </div>
        <div class="doc-grid">
          <div class="doc-item">
            <h3>0–15 分钟 · 知情同意与基线</h3>
            <p>签署知情同意；填写背景问卷（语言方向、口译训练年限、职业时数、听力 / 睡眠自评、游戏 / 多任务经验）；说明实验不评价个人能力，只比较界面条件。</p>
          </div>
          <div class="doc-item">
            <h3>15–25 分钟 · 设备与练习</h3>
            <p>眼动子样本完成校准与 9 点验证；所有被试完成 1 段固定练习试次（不计分），熟悉播放控制、提示模式与「定位原文」操作，确认音量与输出设备。</p>
          </div>
          <div class="doc-item">
            <h3>25–55 分钟 · 正式试次</h3>
            <p>4 个条件 × 4–6 段材料，按拉丁方顺序呈现；每段前后留出准备 / 缓冲时间，段间休息 60–90 秒；条件之间重置提示模式，被试按正常同传方式口译并录音。</p>
          </div>
          <div class="doc-item">
            <h3>55–75 分钟 · 量表与访谈</h3>
            <p>每个条件后立即完成 NASA-TLX（约 1–2 分钟）；全部结束后完成 SUS、模式偏好排序与 15–20 分钟半结构化访谈；发放补偿并说明数据去向。</p>
          </div>
        </div>
      </section>

      <section class="corpus-section" aria-labelledby="res-analysis">
        <div class="section-heading">
          <h2 id="res-analysis">分析计划</h2>
          <p class="side">先预注册再收数据；以估计值与效应量为中心，而不是只报 p 值。</p>
        </div>
        <div class="doc-grid">
          <div class="doc-item">
            <h3>定量分析</h3>
            <p>线性混合模型（LMM）：条件、译员类型及其交互为固定效应，被试与材料为随机截距（必要时随机斜率）；因变量包括 rubric 总分、术语准确率、EVS、NASA-TLX、SUS 与眼动指标。报告估计值、95% 置信区间与标准化效应量。</p>
          </div>
          <div class="doc-item">
            <h3>评分者一致性</h3>
            <p>随机抽取 25% 的口译输出由第二名评分员独立打分，连续分用 ICC、等级分用加权 κ；同一维度分歧 &gt; 1 分先协商，仍不一致交第三名资深译员仲裁。</p>
          </div>
          <div class="doc-item">
            <h3>质性分析</h3>
            <p>访谈与回顾性报告转写后用主题分析（Braun &amp; Clarke）编码：提示信任、分心来源、信息过载阈值、英文术语保留 vs 粤语翻译偏好，并与行为日志做联合展示。</p>
          </div>
          <div class="doc-item">
            <h3>功效、预注册与开放材料</h3>
            <p>8–10 人 pilot 估计效应量与方差后确定正式样本量；在 OSF 预注册假设、条件、主要终点与分析脚本；公开去标识数据、实验脚本与材料清单（受版权限制的音频仅提供来源与获取方式）。</p>
          </div>
        </div>
      </section>

      <section class="corpus-section" aria-labelledby="res-engineering">
        <div class="section-heading">
          <h2 id="res-engineering">工程路线：借鉴 VibeVoice 的技术点</h2>
          <p class="side">参考 <a href="https://github.com/microsoft/VibeVoice" target="_blank" rel="noopener noreferrer">microsoft/VibeVoice</a> 规划从演示原型到真实 ASR 的迁移。官方 README 给出的能力包括：VibeVoice-ASR 支持长音频、Who / When / What 结构化输出与自定义 hotwords；Streaming 版本按音频 chunk 增量输出；BitNet 端侧版本把模型从 4.62 GB 压到 1.58 GB、3+ CPU 线程 RTF &lt; 1。具体语言列表、上下文长度与 demo 形态以仓库当前版本为准。</p>
        </div>
        <div class="table-panel">
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr><th scope="col">技术点</th><th scope="col">VibeVoice 的做法</th><th scope="col">借鉴到 TermPilot</th><th scope="col">原型已落地 / 下一步</th></tr>
              </thead>
              <tbody>
                <tr><td>增量流式解码</td><td>Streaming 版按音频 chunk 到达就逐块出字，不等整段结束（streaming_generate + KV cache 增量）</td><td>把「整句出字幕」改成每 0.5–1s 出 interim 片段、术语命中即弹卡片；页面先用 1.2s 转写 + 0.3s 提示的模拟管线验证交互</td><td><strong>已落地：</strong>逐词流式揭示、模拟延迟、${PROMPT_LATENCY_MS} ms 提示延迟与「正在接收音频流…」占位；下一步用流式模型替换模拟时钟，测首字延迟与 WER</td></tr>
                <tr><td>热词 / 上下文注入</td><td>用户可传 hotwords / context，ASR 在解码时偏向这些词</td><td>把 ${GLOSSARY.length} 条术语（英文全称 + 缩写 + 变体）展开为 ${hw.hotwords} 个热词导出，模拟匹配复用同一别名表；会中新增术语后续可动态加入</td><td><strong>已落地：</strong>exports/hotwords.txt / .json 导出与界面「热词注入 ${GLOSSARY.length} 条 · ${hw.hotwords} 词形」标记（${hw.withAbbr} 个缩写、${hw.multiWord} 个多词短语）；待接入真实 ASR 解码注入并比较注入前后召回与误识率</td></tr>
                <tr><td>统一结构化输出（Who / When / What）</td><td>单次推理直接输出说话人、时间戳、文本，不拆成 ASR + diarization + 对齐三套</td><td>转写数据统一为 {speaker, start_ms, end_ms, text, terms[]}；左侧时间轴、说话人、回放、会后复盘全部复用同一 Schema</td><td><strong>已落地：</strong>termpilot.transcript.v1、exports/transcript-schema.json、每句 DOM data-* 字段、本场 JSON 下载；待接入模型时间戳与说话人分离</td></tr>
                <tr><td>长上下文（整场会议全局上下文）</td><td>整场会议保留全局上下文</td><td>用滚动上下文窗口做术语消歧：前 2 句 / 后 1 句，把缩写与简称回到完整形式，多义短别名用语境关键词校验，并在卡片里显示「上下文依据」</td><td><strong>已落地：</strong>每条命中带上下文依据（完整形式 / 本句呼应 / 前文呼应 / 后文呼应 / 邻句语境 / 上下文词义 / 待复核 / 字面匹配）；下一步用 60 分钟级长上下文做跨段术语消歧</td></tr>
                <tr><td>多语言 + 中英混说</td><td>支持多语言与中英混说（具体语言列表以官方仓库为准）</td><td>对应粤语 / 普通话 / 英语三语语料；术语库保留普通话与粤语（香港）两套译名（AIRDI 卡片已有）</td><td><strong>已落地：</strong>双语译名与粤语（香港）提示、候选扩展词条 ${candidate} 条；粤语 ASR 与真实中英混说识别未接入</td></tr>
                <tr><td>流式服务工程</td><td>官方 demo 提供流式服务接口；推理可配合 Transformers / vLLM 等加速（以仓库为准）</td><td>前端用 SSE / WebSocket 接增量事件；后端可先用模拟流，后接 VibeVoice / Whisper，接口不变</td><td><strong>未开始：</strong>当前是零依赖静态原型；研究实验版先定义事件 schema（interim / final / terms / latency），再替换模拟时钟</td></tr>
                <tr><td>CPU 量化端侧部署（BitNet）</td><td>VibeVoice-ASR-BitNet 用异构量化把模型从 4.62 GB 压到 1.58 GB，3+ CPU 线程 RTF &lt; 1，无需 GPU</td><td>对应「译员笔记本本地跑、音频不出机器」的隐私叙事，替代依赖第三方服务的 Web Speech API</td><td><strong>未开始：</strong>原型无本地 ASR；下一步评估 Apple Silicon / 实验室工作站上的端侧延迟、内存与粤语 / 港式英语准确率</td></tr>
                <tr><td>微调代码（finetuning-asr）</td><td>官方提供 ASR 微调脚本</td><td>用香港本地演讲语料 / 术语做领域适配，对应语料收集与术语管理</td><td><strong>未开始：</strong>现有 2 段真实语料与 ${GLOSSARY.length} 条术语可作为领域适配的种子与评测集</td></tr>
                <tr><td>评测指标（tcpWER / DER）</td><td>用时间约束词错误率 + 说话人错误率评估「谁、何时、说了什么」</td><td>自定义 CAI 指标（见下表）：术语召回率 / 精确率、术语提示延迟、误报率、识别 WER、提示采纳率</td><td><strong>部分落地：</strong>卡片与小结算出提示延迟 ${PROMPT_LATENCY_MS} ms，上下文依据带置信度；其余需要实验版日志与真实 ASR</td></tr>
              </tbody>
            </table>
          </div>
          <p class="table-caption">VibeVoice 目前在原型中<strong>尚未接入</strong>；以上是研究实验版与产品化的工程路线，能力描述以 VibeVoice 官方仓库与论文为准，使用前须核对其许可、研究用途声明及粤语 / 香港口音支持情况。</p>
        </div>

        <div class="doc-grid" style="margin-top:20px">
          <div class="doc-item">
            <h3>不照搬的地方</h3>
            <ul>
              <li><strong>非流式 60 分钟版</strong>：首字延迟太高，不能用于实时提示，只适合会后复盘 / 语料转写。</li>
              <li><strong>把 7B 模型当唯一依赖</strong>：演示现场可能没有 GPU，必须保留模拟模式 / Web Speech 兜底。</li>
              <li><strong>把 hotwords 当术语抽取</strong>：hotwords 只影响识别，术语抽取、翻译、难度判断仍由 matcher / 术语库 / LLM 层完成。</li>
            </ul>
          </div>
          <div class="doc-item">
            <h3>现在就能验证的 4 件事（已落地）</h3>
            <ul>
              <li>统一 Schema：{speaker, start_ms, end_ms, text, terms[]}，本场结束可下载 JSON。</li>
              <li>热词表：${GLOSSARY.length} 条术语 → ${hw.hotwords} 个热词形，界面与导出都可核对。</li>
              <li>提示延迟：卡片显示「术语出现 → 卡片弹出」${PROMPT_LATENCY_MS} ms，小结报告平均延迟。</li>
              <li>滚动上下文消歧：每条卡片显示「上下文依据」，多义词可标记「待复核」。</li>
            </ul>
          </div>
        </div>

        <div class="table-panel" style="margin-top:20px">
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr><th scope="col">CAI 指标</th><th scope="col">定义</th><th scope="col">原型现状</th></tr>
              </thead>
              <tbody>
                <tr><td>术语召回率</td><td>被正确提示的关键术语数 ÷ 应提示术语数（以标注语料为准）</td><td>语料内术语由 matcher 全量命中（TED 15/15、香港 16/16）；真实 ASR 未接入，尚无识别漏召回</td></tr>
                <tr><td>术语精确率 / 误报率</td><td>正确提示数 ÷ 全部提示数；误报数 ÷ 全部提示数</td><td>演示语料人工核对无误报；滚动上下文消歧附加 confidence 与「待复核」标记，供实验版统计</td></tr>
                <tr><td>术语提示延迟</td><td>术语出现 → 卡片弹出（毫秒）</td><td>卡片与本场小结显示模拟管线固定 ${PROMPT_LATENCY_MS} ms（转写 1200 ms + 提示 ${PROMPT_LATENCY_MS} ms）；麦克风模式只测界面响应耗时</td></tr>
                <tr><td>识别 WER / tcpWER</td><td>转写与参考逐字稿的词错误率；tcpWER 加入时间约束与说话人</td><td>当前转写使用官方逐字稿，不能当作 ASR 成绩；接入流式 ASR 后用同一 Schema 对齐计算</td></tr>
                <tr><td>提示采纳率</td><td>提示后 N 秒内采用目标译名的次数 ÷ 提示次数</td><td>需要实验版可导出的本地事件日志与口译录音；当前原型尚未实现</td></tr>
                <tr><td>DER</td><td>说话人分离错误率（谁在何时说话）</td><td>当前每段材料为单讲者，不适用；纳入多讲者 LegCo / 记者会材料后再报告</td></tr>
              </tbody>
            </table>
          </div>
          <p class="table-caption">CAI（Computer-Assisted Interpreting）指标比单报 WER 更贴近同传场景：既看「识别得像不像」，也看「提示得准不准、快不快、译员用不用」。</p>
        </div>
      </section>

      <section class="corpus-section" aria-labelledby="res-hk">
        <div class="section-heading">
          <h2 id="res-hk">为什么把粤语 / 香港本地场景放进实验</h2>
          <p class="side">通用语料难覆盖真实香港会议里的制度专名、中英夹杂与粤语术语选择，这正是实验材料可以做出的差异化。</p>
        </div>
        <div class="doc-grid">
          <div class="doc-item">
            <h3>生态效度</h3>
            <p>真实香港会议语料（特区政府英文演讲、后续 LegCo / 政府记者会 Q&amp;A）带有大量制度专名与中英夹杂；把这类材料纳入实验，比只用通用 TED 演讲更接近译员的工作现场。</p>
          </div>
          <div class="doc-item">
            <h3>可检验的粤语术语设计</h3>
            <p>术语库已为每条术语提供普通话与粤语（香港）对照，并保留 ${candidate} 条候选扩展词条（如 PDPO、LegCo、code-switching、pilot scheme，以及语言技术 / 医疗健康扩展的 NLP、diagnosis 等）。实验可操纵「是否显示粤语译名」「保留英文缩写 vs 本地译名」来检验本地化提示的作用。</p>
          </div>
        </div>
      </section>

      <section class="corpus-section" aria-labelledby="res-boundary">
        <div class="section-heading">
          <h2 id="res-boundary">先把边界说清楚</h2>
        </div>
        <div class="callout coral">${icons.info}<div>
          <p><strong>这个原型现在有什么：</strong>1 段 2 分 10 秒 TED 真实节选（非商业演示）、1 段 1 分 53 秒香港特区政府英文演讲节选（2026 国际院士香港论坛行政长官视频致辞，© 香港特区政府）、${GLOSSARY.length} 条术语（${attested} 条有演示语料实证 + ${candidate} 条候选扩展）、句级中文参考译文、三种提示模式、卡片↔原文双向联动、最近术语条与 1.2s / 0.3s 模拟延迟。</p>
          <p><strong>现在没有什么：</strong>还没有真实被试、眼动或访谈数据；没有真实 LegCo / 政府记者会问答语料；${candidate} 条候选扩展术语尚未在真实语料中验证；原型还没有可导出的持久化事件日志与条件随机化；转写仍使用官方逐字稿 + 匹配（不是 ASR 输出），热词尚未真正注入 ASR 解码，未接入 VibeVoice 或其他真实流式 ASR。上述内容属于实验版的工作范围。</p>
        </div></div>
      </section>

      <section class="corpus-section" aria-labelledby="res-plan">
        <div class="section-heading">
          <h2 id="res-plan">12–16 周准备里程碑</h2>
        </div>
        <div class="roadmap">
          <div class="phase">
            <div class="phase-num">01</div>
            <div class="phase-days">WEEK 1–5</div>
            <h3>材料、伦理与基线</h3>
            <ul>
              <li>补齐 4–6 段授权语料并按难度 / 术语密度匹配</li>
              <li>提交伦理审查；定稿中英双语知情同意与招募材料</li>
              <li>冻结 rubric、NASA-TLX / SUS 流程与访谈提纲</li>
            </ul>
          </div>
          <div class="phase">
            <div class="phase-num">02</div>
            <div class="phase-days">WEEK 6–10</div>
            <h3>实验版原型与可行性</h3>
            <ul>
              <li>加入条件随机化、隐藏模式标签与本地事件日志导出</li>
              <li>眼动 AOI 标定（术语卡 / 最近术语 / 转写区 / 时间码）</li>
              <li>8–10 人 pilot：估效应量、流程时长与设备可行性</li>
            </ul>
          </div>
          <div class="phase">
            <div class="phase-num">03</div>
            <div class="phase-days">WEEK 11–16</div>
            <h3>预注册与正式实验</h3>
            <ul>
              <li>按 pilot 结果修订条件与流程，完成 OSF 预注册</li>
              <li>招募 48–60 人（学生 / 职业各 24–30 人）</li>
              <li>双评口译输出、编码访谈、提交分析与开放材料</li>
            </ul>
          </div>
        </div>
      </section>

      <div class="research-close">
        <div>
          <h2>建议的第一步：8–10 人 pilot，同时验证材料、负荷与眼动可行性。</h2>
          <p>如果你正在准备 RA 面试或研究计划，这一页可以直接展开成：研究问题 → 被试与设计 → 指标 → 流程 → 分析 → 里程碑。也可以先体验右侧提示模式切换，观察同一段香港政府演讲在不同提示密度下的呈现差异。</p>
        </div>
        <div class="research-close-actions">
          <button class="btn btn-primary" type="button" id="researchTryHk">${icons.play}<span>体验香港演讲场景</span></button>
          <a class="btn" href="#/corpus">查看评分 rubric</a>
        </div>
      </div>
    </div>
  `;

  if (!bound) {
    bound = true;
    $('#researchTryHk', root)?.addEventListener('click', () => {
      activateScenario('hk-ai-education-forum');
      window.location.hash = '#/live';
    });
  }
}

export function initResearch() {
  if (!bound) build();
}
