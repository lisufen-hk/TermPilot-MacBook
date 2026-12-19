import { GLOSSARY_BY_ID } from '../../data/glossary.js';
import { $, escapeHtml, difficultyDots, domainSlug } from './helpers.js';

let initialized = false;
let lastTrigger = null;

function focusableIn(root) {
  return Array.from(
    root.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
  ).filter((node) => !node.disabled && node.offsetParent !== null);
}

function onKeydown(event) {
  const backdrop = $('#termModal');
  if (!backdrop || backdrop.hidden) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    closeTermDetail();
    return;
  }
  if (event.key !== 'Tab') return;
  const dialog = $('.modal', backdrop);
  const items = focusableIn(dialog);
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function init() {
  if (initialized) return;
  initialized = true;
  const backdrop = $('#termModal');
  const closeBtn = $('#termModalClose');
  closeBtn?.addEventListener('click', closeTermDetail);
  backdrop?.addEventListener('mousedown', (event) => {
    if (event.target === backdrop) closeTermDetail();
  });
  document.addEventListener('keydown', onKeydown);
}

function renderTerm(term) {
  const slug = domainSlug(term.domain);
  const variants = (term.variants || []).map((v) => `<span class="chip">${escapeHtml(v)}</span>`).join('');
  const abbrChip = term.abbr
    ? `<span class="chip chip-amber">缩写 ${escapeHtml(term.abbr)}</span>`
    : '';
  const variantChips = variants ? `<span class="chip">变体</span>${variants}` : '';
  return `
    <div class="td-top">
      <span class="td-domain domain-${slug}">${escapeHtml(term.domain)}</span>
      ${abbrChip}
      ${term.inClip ? '<span class="chip chip-amber"><i></i>出现在 TED 节选</span>' : ''}
      ${term.inHkExcerpt ? '<span class="chip chip-coral"><i></i>出现在香港演讲节选</span>' : ''}
      ${term.candidate ? '<span class="chip">候选扩展词条 · 未入演示音频</span>' : ''}
      ${!term.candidate && !term.inClip && !term.inHkExcerpt ? '<span class="chip">TED 全篇有词频 · 未入节选</span>' : ''}
    </div>
    <h2 class="td-en" id="termModalTitle" lang="en">${escapeHtml(term.en)}${term.abbr ? `<span class="td-abbr">${escapeHtml(term.abbr)}</span>` : ''}</h2>
    ${(variantChips) ? `<div class="td-variants">${variantChips}</div>` : ''}
    <div class="td-translations">
      <div class="td-trans">
        <div class="td-trans-label"><span class="lang-mark m"></span>普通话</div>
        <div class="td-trans-text">${escapeHtml(term.zhMandarin)}</div>
      </div>
      <div class="td-trans c">
        <div class="td-trans-label"><span class="lang-mark c"></span>粤语（香港）</div>
        <div class="td-trans-text">${escapeHtml(term.zhCantonese)}</div>
        ${term.yueNote ? `<p class="td-yue-note">${escapeHtml(term.yueNote)}</p>` : ''}
      </div>
    </div>
    <div class="td-block">
      <h4>定义</h4>
      <p>${escapeHtml(term.definition)}</p>
    </div>
    <div class="td-block">
      <h4>例句</h4>
      <div class="td-example">
        <p class="ex-en" lang="en">${escapeHtml(term.exampleEn)}</p>
        <p class="ex-zh">${escapeHtml(term.exampleZh)}</p>
      </div>
    </div>
    <div class="td-meta">
      <div class="td-meta-item"><span>领域</span><b>${escapeHtml(term.domain)}</b></div>
      <div class="td-meta-item"><span>演示语料词频</span>${term.candidate ? '<b class="mono">0 次 · 候选扩展词条（未入演示音频）</b>' : `<b class="mono">${term.freq} 次（TED ${term.freqTed} / 香港演讲 ${term.freqHk}）</b>`}</div>
      <div class="td-meta-item"><span>难度</span><b>${difficultyDots(term.difficulty)}　${term.difficulty} / 5</b></div>
      <div class="td-meta-item" style="grid-column: span 2"><span>来源</span><b>${escapeHtml(term.source)}</b></div>
      <div class="td-meta-item"><span>词条 ID</span><b class="mono">${escapeHtml(term.id)}</b></div>
    </div>
    <p class="td-foot">演示级术语整理：译名、粤语表达与定义待领域专家及粤语母语审校复核。词频为演示语料（TED 全篇演讲 + 香港政府演讲节选）中的实际出现次数；候选扩展词条未出现在演示音频中，词频记为 0，待真实语料验证。不代表大规模语料统计。</p>
  `;
}

export function openTermDetail(termId, trigger = null) {
  const term = GLOSSARY_BY_ID.get(termId);
  if (!term) return;
  init();
  lastTrigger = trigger instanceof HTMLElement ? trigger : document.activeElement;
  const backdrop = $('#termModal');
  const content = $('#termModalContent');
  if (!backdrop || !content) return;
  content.innerHTML = renderTerm(term);
  backdrop.hidden = false;
  document.body.classList.add('modal-open');
  const dialog = $('.modal', backdrop);
  requestAnimationFrame(() => {
    dialog?.focus({ preventScroll: true });
  });
}

export function closeTermDetail() {
  const backdrop = $('#termModal');
  if (!backdrop || backdrop.hidden) return;
  backdrop.hidden = true;
  document.body.classList.remove('modal-open');
  if (lastTrigger && document.contains(lastTrigger) && typeof lastTrigger.focus === 'function') {
    lastTrigger.focus({ preventScroll: true });
  }
  lastTrigger = null;
}

export function isTermDetailOpen() {
  const backdrop = $('#termModal');
  return Boolean(backdrop && !backdrop.hidden);
}
