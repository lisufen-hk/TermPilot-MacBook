/**
 * 术语库页面：搜索、领域筛选、仅演示音频、导出入口与词条详情。
 */
import { GLOSSARY, DOMAINS } from '../../data/glossary.js';
import { $, $$, escapeHtml, icons, difficultyDots, domainSlug } from './helpers.js';
import { openTermDetail } from './term-detail.js';

const state = {
  query: '',
  domain: 'all',
  clipOnly: false,
};

let els = null;
let bound = false;

function domainCounts() {
  const map = new Map();
  for (const t of GLOSSARY) map.set(t.domain, (map.get(t.domain) || 0) + 1);
  return map;
}

function filtered() {
  const q = state.query.trim().toLowerCase();
  return GLOSSARY.filter((t) => {
    if (state.domain !== 'all' && t.domain !== state.domain) return false;
    if (state.clipOnly && !t.inExcerpt) return false;
    if (!q) return true;
    const hay = [t.en, t.abbr, ...(t.variants || []), t.zhMandarin, t.zhCantonese, t.definition, t.source, t.domain]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}

function rowHtml(t) {
  const slug = domainSlug(t.domain);
  const variants = (t.variants || []).length
    ? `<div class="g-variants">变体：${escapeHtml(t.variants.join(' / '))}</div>`
    : '';
  return `
    <tr data-term-id="${t.id}" class="domain-${slug}">
      <td>
        <div class="g-en" lang="en">
          <span>${escapeHtml(t.en)}</span>
          ${t.abbr ? `<span class="g-abbr">${escapeHtml(t.abbr)}</span>` : ''}
          ${t.candidate ? '<span class="g-candidate">候选</span>' : ''}
        </div>
        ${variants}
      </td>
      <td><div class="g-mandarin">${escapeHtml(t.zhMandarin)}</div></td>
      <td><div class="g-cantonese">${escapeHtml(t.zhCantonese)}</div></td>
      <td><span class="g-domain">${escapeHtml(t.domain)}</span></td>
      <td>${t.candidate
        ? '<div class="g-freq g-freq-candidate">0<small>候选扩展词 · 未入演示音频</small></div>'
        : `<div class="g-freq">${t.freq}<small>TED ${t.freqTed} / 港 ${t.freqHk}</small></div>`}</td>
      <td><span class="g-diff" title="难度 ${t.difficulty} / 5">${difficultyDots(t.difficulty)}</span></td>
      <td><button class="g-open" type="button" data-open-id="${t.id}">查看词条</button></td>
    </tr>
  `;
}

function render() {
  if (!els) return;
  const list = filtered();
  els.body.innerHTML = list.map(rowHtml).join('');
  if (list.length === 0) {
    els.empty.innerHTML = '没有找到匹配的术语。<br>试试更换关键词，或点击「全部」并取消「仅看演示音频中出现的术语」。';
  }
  els.empty.hidden = list.length > 0;
  els.table.hidden = list.length === 0;
  const excerptCount = GLOSSARY.filter((t) => t.inExcerpt).length;
  const candidateCount = GLOSSARY.filter((t) => t.candidate).length;
  els.count.innerHTML = `显示 <b>${list.length}</b> / ${GLOSSARY.length} 条　·　演示音频内 ${excerptCount} 条　·　候选扩展 ${candidateCount} 条`;
  $$('.filter-chip', els.chips).forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.domain === state.domain));
  });
}

function build() {
  const root = $('#view-glossary');
  const counts = domainCounts();
  const attestedCount = GLOSSARY.filter((t) => t.attested).length;
  const candidateCount = GLOSSARY.filter((t) => t.candidate).length;
  const excerptCount = GLOSSARY.filter((t) => t.inExcerpt).length;
  root.innerHTML = `
    <div class="page">
      <div class="page-intro">
        <span class="page-kicker">术语库 · AI × 教育 × 香港本地场景 + 语言技术 / 医疗健康</span>
        <h1>一套为同传准备的<br>AI 教育术语库。</h1>
        <p class="page-lead">${GLOSSARY.length} 条术语中，${attestedCount} 条在演示语料里有真实词频——TED 2023 Sal Khan 演讲全篇，加上 2026 国际院士香港论坛行政长官英文演讲节选（其中 ${excerptCount} 条出现在两段演示音频内）；另 ${candidateCount} 条是候选扩展词条（包括语言技术 / 医疗健康扩展的 NLP、neural networks、diagnosis 等词条，以及 LegCo、PDPO、code-switching 等粤语 / 香港制度词条），待真实语料验证。每条同时给出普通话与粤语（香港）译名、缩写、变体、定义、例句、来源与频次。</p>
        <div class="stat-row" aria-label="术语库统计">
          <div class="stat"><b>${GLOSSARY.length}</b><span>条术语</span></div>
          <div class="stat"><b>${DOMAINS.length}</b><span>个领域</span></div>
          <div class="stat"><b>${attestedCount}</b><span>条有演示语料实证词频</span></div>
          <div class="stat"><b>${candidateCount}</b><span>条候选扩展词条</span></div>
        </div>
      </div>

      <div class="glossary-panel">
        <div class="glossary-bar">
          <div class="glossary-bar-top">
            <div class="search-field glossary-search">
              ${icons.search}
              <input id="glSearch" type="search" placeholder="搜索英文、缩写或中文，例如 LLM、出貓" autocomplete="off" aria-label="搜索术语库">
            </div>
          </div>
          <div class="domain-chips" id="glChips" role="group" aria-label="按领域筛选">
            <button class="filter-chip" type="button" data-domain="all" aria-pressed="true">全部 ${GLOSSARY.length}</button>
            ${DOMAINS.map((d) => `<button class="filter-chip domain-${domainSlug(d)}" type="button" data-domain="${escapeHtml(d)}" aria-pressed="false"><i aria-hidden="true"></i>${escapeHtml(d)} ${counts.get(d) || 0}</button>`).join('')}
          </div>
          <div class="glossary-bar-bottom">
            <span class="result-count" id="glCount"></span>
            <div class="glossary-actions">
              <label class="check-inline"><input type="checkbox" id="glClipOnly"> 仅看演示音频中出现的术语</label>
              <a class="btn btn-sm" href="exports/glossary.csv" download>${icons.download}<span>下载 CSV</span></a>
              <a class="btn btn-sm" href="exports/glossary.json" download>${icons.download}<span>下载 JSON</span></a>
            </div>
          </div>
        </div>
        <div class="glossary-table-wrap">
          <table class="glossary-table" id="glTable">
            <thead>
              <tr>
                <th scope="col">英文术语与变体</th>
                <th scope="col">普通话</th>
                <th scope="col">粤语（香港）</th>
                <th scope="col">领域</th>
                <th scope="col">演示语料词频（TED / 香港演讲）</th>
                <th scope="col">难度</th>
                <th scope="col"><span class="sr-only">操作</span></th>
              </tr>
            </thead>
            <tbody id="glBody"></tbody>
          </table>
          <div class="glossary-empty" id="glEmpty" hidden></div>
        </div>
      </div>
      <p class="glossary-note">词频 = 该术语在 TED 全篇演讲（约 2,997 词）与香港政府演讲节选（11 句 / 113.2 秒）中按最长非重叠匹配统计的出现次数，由 <code class="inline-code">scripts/build-exports.mjs</code> 自动计算；候选扩展词条未在演示音频出现，词频记为 0。术语译文、定义与粤语表达为演示级整理，正式用于会议前须经领域专家与粤语母语审校。CSV 为 UTF-8 BOM 编码，可直接用 Excel 打开。</p>
    </div>
  `;

  els = {
    search: $('#glSearch', root),
    chips: $('#glChips', root),
    count: $('#glCount', root),
    clipOnly: $('#glClipOnly', root),
    table: $('#glTable', root),
    body: $('#glBody', root),
    empty: $('#glEmpty', root),
  };

  if (!bound) {
    bound = true;
    els.search.addEventListener('input', () => {
      state.query = els.search.value;
      render();
    });
    els.clipOnly.addEventListener('change', () => {
      state.clipOnly = els.clipOnly.checked;
      render();
    });
    els.chips.addEventListener('click', (event) => {
      const chip = event.target.closest('.filter-chip');
      if (!chip) return;
      state.domain = chip.dataset.domain;
      render();
    });
    els.body.addEventListener('click', (event) => {
      const row = event.target.closest('tr[data-term-id]');
      if (!row) return;
      const trigger = event.target.closest('.g-open') || $('.g-open', row);
      openTermDetail(row.dataset.termId, trigger);
    });
  }
  render();
}

export function initGlossary() {
  if (!bound) build();
}
