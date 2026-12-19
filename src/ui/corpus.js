/**
 * 语料与标注页面：句级平行语料、标注规范、难度与评分 rubric、公开数据集、版权与伦理。
 */
import { GLOSSARY } from '../../data/glossary.js';
import { SCENARIOS, TED_SCENARIO, HK_SCENARIO } from '../../data/scenarios.js';
import { createMatcher } from '../core/matcher.js';
import { buildTimeline } from '../core/timeline.js';
import { buildHotwords, hotwordStats } from '../core/hotwords.js';
import { buildTranscriptSchema, SCHEMA_ID, PROMPT_LATENCY_MS } from '../core/schema.js';
import { $, $$, escapeHtml, icons, formatTime, difficultyDots } from './helpers.js';
import { openTermDetail } from './term-detail.js';

const matcher = createMatcher(GLOSSARY);
const TIMELINES = new Map(SCENARIOS.map((sc) => [sc.id, buildTimeline(sc, matcher)]));

let activeId = TED_SCENARIO.id;
let els = null;
let bound = false;

function termChips(hits) {
  if (!hits.length) return '<span class="p-term-none">—</span>';
  return hits.map((h) => {
    const t = GLOSSARY.find((x) => x.id === h.termId);
    return `<button class="p-term" type="button" data-open-term="${t.id}" title="查看「${escapeHtml(t.zhMandarin)}」词条"><b>${escapeHtml(t.abbr || '术语')}</b>${escapeHtml(t.en)}</button>`;
  }).join('');
}

function parallelRows(scenario, timeline) {
  return timeline.sentences.map((s) => `
    <tr>
      <td class="p-time">${formatTime(s.start)}<span>${formatTime(s.end)}</span></td>
      <td>
        <span class="p-speaker">${escapeHtml(s.speaker)} · 难度 ${s.difficulty}/5</span>
        <div class="p-en" lang="en">${escapeHtml(s.en)}</div>
      </td>
      <td><div class="p-zh" lang="zh-CN">${escapeHtml(s.zh)}</div></td>
      <td><div class="p-terms">${termChips(s.hits)}</div></td>
      <td><span class="p-diff" title="难度 ${s.difficulty} / 5" aria-label="难度 ${s.difficulty} / 5">${difficultyDots(s.difficulty)}</span></td>
    </tr>
  `).join('');
}

function renderParallel(id) {
  activeId = id;
  const scenario = SCENARIOS.find((s) => s.id === id);
  const timeline = TIMELINES.get(id);
  const isHk = scenario.region === 'hk';
  $$('.par-tab', els.wrap).forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.scenario === id)));

  const notice = isHk
    ? `<div class="parallel-notice hk"><b>香港特区政府演讲节选：</b>${escapeHtml(scenario.attribution)} ${escapeHtml(scenario.modeNote)} 许可：${escapeHtml(scenario.license)}</div>`
    : `<div class="parallel-notice"><b>TED 真实节选：</b>${escapeHtml(scenario.attribution)} ${escapeHtml(scenario.modeNote)} 许可：${escapeHtml(scenario.license)}</div>`;

  const fileBase = isHk ? 'hk-ai-education-forum-parallel' : 'ted-excerpt-parallel';
  const unique = new Set(timeline.hits.map((h) => h.termId)).size;
  const rows = parallelRows(scenario, timeline);

  els.scroll.innerHTML = `
    <table class="parallel-table">
      <thead>
        <tr>
          <th scope="col">时间</th>
          <th scope="col">英文原文 · 说话人</th>
          <th scope="col">中文参考译文</th>
          <th scope="col">术语标签</th>
          <th scope="col">难度</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
  els.notice.outerHTML = notice;
  els.notice = $('.parallel-notice', els.wrap);
  els.foot.innerHTML = `
    <span>${timeline.sentences.length} 句 · ${timeline.hits.length} 次术语命中 · ${unique} 个不同术语 · 中文译文仅用于复盘与评测</span>
    <span style="display:inline-flex;gap:6px;flex-wrap:wrap">
      <a class="btn" href="exports/${fileBase}.csv" download>${icons.download}<span>CSV</span></a>
      <a class="btn" href="exports/${fileBase}.json" download>${icons.download}<span>JSON（含毫秒与术语标签）</span></a>
    </span>
  `;
  els.count.textContent = `${scenario.title} · ${timeline.sentences.length} 句 / ${scenario.duration} 秒`;
}

function build() {
  const root = $('#view-corpus');
  const tedTl = TIMELINES.get(TED_SCENARIO.id);
  const hkTl = TIMELINES.get(HK_SCENARIO.id);
  const glossaryById = new Map(GLOSSARY.map((t) => [t.id, t]));
  const hw = hotwordStats(buildHotwords(GLOSSARY));
  const sampleSchema = buildTranscriptSchema(HK_SCENARIO, hkTl, glossaryById);
  const sampleJson = JSON.stringify(
    {
      schema: sampleSchema.schema,
      scenario: { id: sampleSchema.scenario.id, duration_ms: sampleSchema.scenario.duration_ms },
      participants: sampleSchema.participants,
      segments: [sampleSchema.segments[1]],
    },
    null,
    2,
  );

  root.innerHTML = `
    <div class="page">
      <div class="page-intro">
        <span class="page-kicker">语料与标注 · 可复用资产</span>
        <h1>语料、译文与标注规范，一起交付。</h1>
        <p class="page-lead">原型不只是一个界面：随附 2 分 10 秒 TED 真实节选与 1 分 53 秒香港特区政府英文演讲节选、${GLOSSARY.length} 条双语术语（${GLOSSARY.filter((t) => t.attested).length} 条有语料实证，${GLOSSARY.filter((t) => t.candidate).length} 条候选扩展）、逐句中文参考译文；并给出可复用的标注字段、难度锚点、译员表现评分 rubric、公开数据集选型，以及版权与伦理审查清单。</p>
        <div class="stat-row" aria-label="语料统计">
          <div class="stat"><b>${TED_SCENARIO.duration}<em>秒</em></b><span>TED 真实节选 · ${tedTl.sentences.length} 句</span></div>
          <div class="stat"><b>${HK_SCENARIO.duration}<em>秒</em></b><span>香港政府演讲节选 · ${hkTl.sentences.length} 句</span></div>
          <div class="stat"><b>${tedTl.sentences.length + hkTl.sentences.length}<em>句</em></b><span>句级对齐 · 含中文参考译文</span></div>
          <div class="stat"><b>${GLOSSARY.length}<em>条</em></b><span>双语术语（含缩写与变体）</span></div>
        </div>
      </div>

      <section class="corpus-section" aria-labelledby="sec-parallel">
        <div class="section-heading">
          <h2 id="sec-parallel">句级平行语料</h2>
          <p class="side">术语标签由 <code class="inline-code">matcher.js</code> 自动标注；点击任意标签可查看词条。</p>
        </div>
        <div class="parallel-wrap" id="parallelWrap">
          <div class="parallel-toolbar">
            <div class="scenario-tabs" role="tablist" aria-label="选择语料">
              ${SCENARIOS.filter((sc) => sc.kind === 'real-excerpt').map((sc) => `
                <button class="scenario-tab par-tab" type="button" role="tab" data-scenario="${sc.id}" data-kind="${sc.kind}" data-region="${sc.region || 'intl'}" aria-selected="false">
                  <span class="tab-dot" aria-hidden="true"></span>${escapeHtml(sc.shortLabel)}
                </button>`).join('')}
            </div>
            <span class="result-count" id="parallelCount"></span>
          </div>
          <div class="parallel-scroll" id="parallelScroll"></div>
          <div class="parallel-foot" id="parallelFoot"></div>
        </div>
      </section>

      <section class="corpus-section" aria-labelledby="sec-schema">
        <div class="section-heading">
          <h2 id="sec-schema">标注规范</h2>
          <p class="side">与导出文件 <code class="inline-code">exports/*-parallel.json</code> 字段一一对应；目标是把「能看的演示」变成「能复用的数据」。</p>
        </div>
        <div class="doc-grid">
          <div class="doc-item">
            <h3>时间戳 <span class="mini-tag">start_ms · end_ms</span></h3>
            <p>句级起止时间以毫秒存储并导出（页面用秒显示）。真实片段以 TED 官方时间轴为初值、再人工听审校正；边界误差目标 ≤ 100 ms 才进入正式集。句间留白不强行补齐，停顿超过 1.5 秒标 <span class="inline-code">pause_after</span>。</p>
          </div>
          <div class="doc-item">
            <h3>句级对齐 <span class="mini-tag">segment_id</span></h3>
            <p>以完整语义句为对齐单位，英文与中文参考译文一一对应。过长的复合句在自然停顿处切分（例如 TED 片段 t09/t10、t12/t13），不把不同说话人并入同一句；同一说话人的断续短句可合并，但不得跨句改写原意。</p>
          </div>
          <div class="doc-item">
            <h3>术语标签 <span class="mini-tag">term_tags[]</span></h3>
            <p>先用最长非重叠匹配自动初标，再人工复核缩写、代词与跨句指代。每条记录含 <span class="inline-code">term_id</span>、<span class="inline-code">surface</span>、<span class="inline-code">start_ms</span>；同一句内同一术语只记首次出现，行内高亮则保留全部出现位置。</p>
          </div>
          <div class="doc-item">
            <h3>难度评级 <span class="mini-tag">difficulty · 1–5</span></h3>
            <p>D1 日常词短句；D2 少量领域词；D3 多个术语或较长句；D4 术语密集、含统计或制度概念；D5 高密度叠加数字、长机构名或制度概念（如香港演讲 h10 的奖学金计划全称、h09 的比例与制度词）。由两名标注员独立评级，分歧 ≥ 2 级时交第三人仲裁。</p>
          </div>
          <div class="doc-item">
            <h3>说话人信息 <span class="mini-tag">speaker · speaker_role</span></h3>
            <p>公开演讲按公开身份署名（Sal Khan / 演讲者；John Lee / 香港特别行政区行政长官）。非公开会议必须去标识：以 <span class="inline-code">SPK01</span> 等代码替代姓名，并在独立映射表中保存对应关系；模拟或去标识数据须显式标注，不得与真实会议记录混放。</p>
          </div>
          <div class="doc-item">
            <h3>质量控制 <span class="mini-tag">QC</span></h3>
            <p>每批随机抽 10% 由第二人复核，分别统计时间戳边界、译文忠实度、术语标签错误率。建议难度与术语标签的标注者间一致性达到 Cohen's κ ≥ 0.75；译文采用「忠实 / 完整 / 术语一致」三项 1–5 分双评。</p>
          </div>
        </div>

        <div class="table-panel" style="margin-top:20px">
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr><th scope="col">字段</th><th scope="col">类型</th><th scope="col">必填</th><th scope="col">说明</th></tr>
              </thead>
              <tbody>
                <tr><td>segment_id</td><td class="num">string</td><td>是</td><td>句级唯一 ID，例如 <span class="inline-code">t05</span>、<span class="inline-code">h10</span></td></tr>
                <tr><td>start_ms / end_ms</td><td class="num">integer</td><td>是</td><td>句级起止毫秒；须单调、不重叠、不超过音频时长</td></tr>
                <tr><td>speaker / speaker_role</td><td class="num">string</td><td>是</td><td>说话人显示名与角色；模拟或去标识数据须显式标注</td></tr>
                <tr><td>en / zh</td><td class="num">string</td><td>是</td><td>英文原文（仅规范标点）与普通话参考译文</td></tr>
                <tr><td>term_tags[]</td><td class="num">array</td><td>是</td><td>term_id、en、zhMandarin、zhCantonese、time；无术语时为空数组</td></tr>
                <tr><td>difficulty</td><td class="num">1–5</td><td>是</td><td>句级难度评级；用于抽样、课程编排与评测分层</td></tr>
                <tr><td>kind / notice / license</td><td class="num">string</td><td>是</td><td>场景级元数据：真实节选或模拟、来源署名、授权与使用边界</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section class="corpus-section" aria-labelledby="sec-transcript-schema">
        <div class="section-heading">
          <h2 id="sec-transcript-schema">统一转写 Schema 与热词导出</h2>
          <p class="side">把转写数据统一成 <code class="inline-code">{speaker, start_ms, end_ms, text, terms[]}</code>：时间轴、说话人、回放、会后复盘与导出共用同一份结构。</p>
        </div>
        <div class="doc-grid">
          <div class="doc-item">
            <h3>Who / When / What <span class="mini-tag">${SCHEMA_ID}</span></h3>
            <p>每句含 <span class="inline-code">speaker</span> / <span class="inline-code">speaker_id</span>、毫秒起止、英文原文与参考译文；每条术语含 <span class="inline-code">term_id</span>、<span class="inline-code">surface</span>、<span class="inline-code">start_ms</span>、<span class="inline-code">end_ms</span>、<span class="inline-code">prompt_latency_ms</span>（模拟管线 ${PROMPT_LATENCY_MS} ms）与滚动上下文消歧得到的 <span class="inline-code">context</span>（上下文依据）。实时同传页每句 DOM 也带同一组字段，本场结束后可一键下载本场 JSON。</p>
          </div>
          <div class="doc-item">
            <h3>热词注入 <span class="mini-tag">hotwords · ${hw.hotwords}</span></h3>
            <p>把 ${GLOSSARY.length} 条术语展开为 ${hw.hotwords} 个热词（英文全称、${hw.withAbbr} 个缩写、${hw.multiWord} 个多词短语）。模拟模式直接复用同一套别名做匹配；接入真实 ASR 时作为 hotwords / Whisper <span class="inline-code">initial_prompt</span> 注入——<strong>当前尚未接入真实 ASR</strong>。热词只影响识别偏置，不替代术语抽取、翻译与难度判断。</p>
          </div>
        </div>
        <div class="schema-grid">
          <pre class="schema-code" id="schemaSample" aria-label="统一转写 Schema 示例"><code>${escapeHtml(sampleJson)}</code></pre>
          <div class="schema-side">
            <div class="schema-downloads">
              <a class="btn" href="exports/transcript-schema.json" download>${icons.download}<span>transcript-schema.json</span></a>
              <a class="btn" href="exports/hotwords.txt" download>${icons.download}<span>hotwords.txt</span></a>
              <a class="btn" href="exports/hotwords.json" download>${icons.download}<span>hotwords.json</span></a>
            </div>
            <p class="table-caption">示例为香港演讲第 2 句（h02）：<span class="inline-code">speaker</span> + <span class="inline-code">start_ms</span> / <span class="inline-code">end_ms</span> + <span class="inline-code">terms[]</span>，其中 AIRDI 的上下文依据为「完整形式」。完整文件包含两段真实语料共 ${tedTl.sentences.length + hkTl.sentences.length} 句。</p>
          </div>
        </div>
      </section>

      <section class="corpus-section" aria-labelledby="sec-rubric">
        <div class="section-heading">
          <h2 id="sec-rubric">译员表现评分 rubric</h2>
          <p class="side">中文参考译文只用于复盘与评测，不建议在跟会时提前阅读。下表为演示建议权重，可按研究目标调整。</p>
        </div>
        <div class="table-panel">
          <div class="table-scroll">
            <table class="data-table rubric-table">
              <thead>
                <tr><th scope="col">维度</th><th scope="col">权重</th><th scope="col">5 分 · 优秀</th><th scope="col">3 分 · 合格</th><th scope="col">1 分 · 待改进</th></tr>
              </thead>
              <tbody>
                <tr><td>术语准确性</td><td class="num">30%</td><td>关键术语译名准确、前后一致，符合领域与香港本地用法</td><td>主要术语正确，偶有不一致或不够地道</td><td>关键术语误译、漏译或同一术语前后矛盾</td></tr>
                <tr><td>完整度</td><td class="num">25%</td><td>信息点完整，无实质遗漏或无故增译</td><td>漏掉次要信息，核心意思保留</td><td>明显漏译、错译，影响听众理解</td></tr>
                <tr><td>流畅与衔接</td><td class="num">20%</td><td>目标语自然，逻辑衔接顺畅，几乎无口头语</td><td>基本流畅，有停顿或自我修正但不妨碍理解</td><td>频繁卡顿、句子破碎，难以跟上</td></tr>
                <tr><td>时滞与同步</td><td class="num">15%</td><td>跟上源语节奏，听说时差（EVS）稳定，建议 ≤ 3–4 秒</td><td>偶有落后但能在数秒内追回</td><td>长时间落后或大面积丢失信息</td></tr>
                <tr><td>粤语 / 香港本地化</td><td class="num">10%</td><td>香港术语、口语表达与中英夹杂处理自然</td><td>基本符合香港用法，少量表达偏书面或普通话化</td><td>直接照搬普通话或内地用语，不符合香港语境</td></tr>
              </tbody>
            </table>
          </div>
          <p class="table-caption">总分 = Σ（维度得分 × 权重），满分 5 分。建议两名评分员独立打分后取平均；同一维度分歧 &gt; 1 分先协商，仍不一致交第三名资深译员仲裁。EVS = ear-voice span（听说时差）。</p>
        </div>
      </section>

      <section class="corpus-section" aria-labelledby="sec-datasets">
        <div class="section-heading">
          <h2 id="sec-datasets">公开数据集选型</h2>
          <p class="side">按「能补哪类能力」挑选，而不是把数据集堆在一起。许可与商用条款以各数据集官方页面为准；本原型未打包任何下列数据集。</p>
        </div>
        <div class="table-panel">
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr><th scope="col">数据集</th><th scope="col">语言 / 形态</th><th scope="col">在本项目里的用途</th><th scope="col">使用提示</th></tr>
              </thead>
              <tbody>
                <tr><td>MUST-C</td><td>英 ↔ 德/西/法/意/荷/葡/罗 · 语音翻译</td><td>端到端语音翻译基线；真实讲座语体</td><td>非商业研究为主；TED 源视频有额外限制，以官方条款为准</td></tr>
                <tr><td>Europarl-ST</td><td>多语欧洲议会 · 语音 + 转写 + 翻译</td><td>议会正式语体、口译式场景的对照语料</td><td>引用与再分发须核验官方条款</td></tr>
                <tr><td>TED2020</td><td>多语 TED 演讲 · 语音 + 字幕</td><td>与演示片段同源风格；术语与字幕句级对齐</td><td>TED 内容通常为 CC BY-NC-ND 4.0；不可商用或改编分发</td></tr>
                <tr><td>UN Parallel Corpus</td><td>联合国六种官方语言 · 纯文本平行语料</td><td>术语一致性、多语译名挖掘（无音频）</td><td>按联合国使用条款；只做文本对齐，不做声学训练</td></tr>
                <tr><td>EPIC</td><td>欧洲议会原声与口译转写 · 口译语料</td><td>真实口译产出研究、译员行为与评分基线</td><td>研究用途；需按官方流程申请与署名</td></tr>
                <tr><td>GigaSpeech</td><td>英语长音频 · ASR</td><td>多领域英语声学与语言模型</td><td>按官方许可；音频来源多样，需逐项核对</td></tr>
                <tr><td>TED-LIUM 3</td><td>英语 TED 演讲 · ASR（数百小时）</td><td>英语转写模型与时间戳对齐</td><td>TED 非商业限制；不宜用于商业 ASR 产品</td></tr>
                <tr><td>Common Voice</td><td>多语种众包朗读 · 语音</td><td>口音覆盖、低资源语言、粤语 / 普通话朗读数据</td><td>音频多为 CC0；仍须遵守平台条款与贡献者隐私规范</td></tr>
                <tr><td>HKUST / MDCC</td><td>粤语（香港）· 语音识别语料</td><td>粤语 ASR、香港口音与中英夹杂研究</td><td>通常需遵守官方研究许可或申请流程；不要假设可商用</td></tr>
                <tr><td>AISHELL</td><td>普通话 · 语音识别语料</td><td>普通话 ASR 基线与口音鲁棒性对照</td><td>按官方仓库 LICENSE 使用</td></tr>
              </tbody>
            </table>
          </div>
          <p class="table-caption">本原型的 TED 片断来自 TED 官网公开视频流与官方英文时间轴，仅作非商业演示，不是 TED2020 数据集的再分发。香港场景为香港特区政府新闻稿所载 2026 国际院士香港论坛行政长官英文视频致辞节选（info.gov.hk / ISD webcast），© The Government of the Hong Kong Special Administrative Region，仅作非商业演示并署名，不属于任何公开数据集。</p>
        </div>
      </section>

      <section class="corpus-section" aria-labelledby="sec-ethics">
        <div class="section-heading">
          <h2 id="sec-ethics">版权与伦理审查</h2>
          <p class="side">语料进入研究或产品之前，先把「能不能用、怎么用、出了事谁负责」写清楚。</p>
        </div>
        <div class="ethics-grid">
          <div class="doc-item">
            <h3>版权与署名</h3>
            <p>TED 节选仅作非商业演示并署名、链接原页面；不再分发原始音视频，公开或商用前须复核 TED 官方条款。香港演讲节选版权属香港特区政府，据 info.gov.hk 重要告示仅作非转售、内容准确并注明来源的演示使用；公开或商用前须复核 ISD webcast 条款。公开数据集不上传到本仓库，按各自许可单独获取。</p>
          </div>
          <div class="doc-item">
            <h3>香港《个人资料（私隐）条例》<span class="mini-tag">PDPO · Cap. 486</span></h3>
            <p>处理会议录音与学生资料时，逐项核对六项保护资料原则：收集目的与方式、准确性与保留期限、使用限制、保安措施、开放与透明度、查阅与更正。大规模处理前建议完成私隐影响评估（PIA），并指定资料保留与删除时间表。</p>
          </div>
          <div class="doc-item">
            <h3>知情同意</h3>
            <p>录音前说明用途（研究 / 产品 / 演示）、范围、保存期限、访问者、潜在风险与退出权；未成年人须取得监护人同意。若资料用于训练模型，应单独取得同意，不与一般录音同意混在一起。保留同意书版本与撤回记录。</p>
          </div>
          <div class="doc-item">
            <h3>去标识与匿名化</h3>
            <p>姓名、学校、职位等替换为代码，映射表与语料分开保存并限制访问。声纹与语音本身具有可识别性：匿名化文本不等于匿名化音频，公开语音前应评估再识别风险，必要时做片段裁剪、音高/声道处理或只发布转写。</p>
          </div>
          <div class="doc-item coral">
            <h3>麦克风模式的隐私边界</h3>
            <p>本原型的「实时麦克风」调用浏览器 Web Speech API；在 Chrome / Edge 中，音频会发送至浏览器厂商的语音识别服务。请勿在涉密会议或未获同意的对话中使用。生产环境若有保密要求，应替换为本地或专属云 ASR，并在界面明确告知。</p>
          </div>
          <div class="doc-item jade">
            <h3>伦理审查与发布</h3>
            <p>涉及真人录音的研究应先取得机构审查（IRB / HREC）批准；禁止隐蔽录音；标注员签署保密协议；模拟与真实语料分区存放、显著标注。演示与发布时如实说明样本规模与局限，不把 ${GLOSSARY.length} 条演示术语库（其中 ${GLOSSARY.filter((t) => t.candidate).length} 条为候选扩展词条）包装成权威标准。</p>
          </div>
        </div>
        <div class="ethics-foot">
          <div class="callout">${icons.info}<div><strong>法律声明：</strong>以上为产品与研究设计层面的伦理清单，不构成法律意见。涉及真实会议、未成年人或个人资料的具体项目，应向所在机构的资料保护主任或法律顾问确认。</div></div>
          <div class="callout coral">${icons.info}<div><strong>原型边界：</strong>当前真实语料为 TED 2023 节选与香港特区政府 2026 国际院士香港论坛英文演讲节选；尚无真实 LegCo / 政府记者会问答或口译输出语料，${GLOSSARY.filter((t) => t.candidate).length} 条香港制度候选术语待验证。真实 LegCo / 政府发布会语料的采集、授权与匿名化，是下一阶段试点的核心工作。</div></div>
        </div>
      </section>
    </div>
  `;

  els = {
    wrap: $('#parallelWrap', root),
    scroll: $('#parallelScroll', root),
    foot: $('#parallelFoot', root),
    count: $('#parallelCount', root),
    notice: $('.parallel-notice', root) || null,
  };

  // 在工具栏下方插入 notice 占位（renderParallel 会用 outerHTML 替换）
  const placeholder = document.createElement('div');
  placeholder.className = 'parallel-notice';
  els.wrap.insertBefore(placeholder, els.scroll);
  els.notice = placeholder;

  if (!bound) {
    bound = true;
    els.wrap.addEventListener('click', (event) => {
      const tab = event.target.closest('.par-tab');
      if (tab) {
        renderParallel(tab.dataset.scenario);
        return;
      }
      const termBtn = event.target.closest('[data-open-term]');
      if (termBtn) openTermDetail(termBtn.dataset.openTerm, termBtn);
    });
  }
  renderParallel(TED_SCENARIO.id);
}

export function initCorpus() {
  if (!bound) build();
}
