/**
 * 个性化设置弹窗：场合风格、个人语料库上传（浏览器本地解析）与说话者画像显示。
 * 导出的状态读取函数供 live.js 组装 /api/rewrite 载荷使用。
 */
import { $, escapeHtml } from './helpers.js';
import {
  STYLE_PRESETS,
  STYLE_IDS,
  DEFAULT_PERSONALIZATION,
  EMPTY_CORPUS,
  MAX_CORPUS_FILE_BYTES,
  MAX_TERMS,
  MAX_PAIRS,
  MAX_TEXT_LINES,
  parseCorpusFile,
  mergeCorpus,
  corpusCounts,
  corpusHasContent,
  adaptationHints,
  RATE_LABELS,
  EXPRESSION_LABELS,
} from '../core/personalization.js';

const STORAGE_KEY = 'termpilot.personalization.v1';

let state = DEFAULT_PERSONALIZATION();
let llmStatus = { configured: false, model: '', protocol: '', baseUrl: '' };
let hooks = { getSpeakerProfile: () => null, onChange: null };
let initialized = false;
let modalBackdrop = null;
let modalDialog = null;
let contentEl = null;
let lastTrigger = null;
let importMessages = [];

function sanitizeCorpus(raw) {
  if (!raw || typeof raw !== 'object') return EMPTY_CORPUS();
  const list = (arr) => (Array.isArray(arr) ? arr.filter((x) => x && typeof x === 'object') : []);
  return {
    files: list(raw.files),
    terms: list(raw.terms).filter((t) => typeof t.source === 'string' && typeof t.target === 'string'),
    pairs: list(raw.pairs).filter((t) => typeof t.source === 'string' && typeof t.target === 'string'),
    textLines: Array.isArray(raw.textLines) ? raw.textLines.filter((x) => typeof x === 'string') : [],
  };
}

function loadState() {
  const base = DEFAULT_PERSONALIZATION();
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return base;
    return {
      style: STYLE_PRESETS[raw.style] ? raw.style : 'neutral',
      toneNote: typeof raw.toneNote === 'string' ? raw.toneNote.slice(0, 240) : '',
      speakerAdaptive: raw.speakerAdaptive !== false,
      corpus: sanitizeCorpus(raw.corpus),
    };
  } catch {
    return base;
  }
}

function saveState() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        style: state.style,
        toneNote: state.toneNote,
        speakerAdaptive: state.speakerAdaptive,
        corpus: state.corpus,
      }),
    );
  } catch {
    /* localStorage 配额不足或隐私模式时忽略持久化，本次会话仍可使用 */
  }
}

export function getPersonalizationState() {
  return state;
}

export function getCorpus() {
  return state.corpus;
}

export function getLlmStatus() {
  return llmStatus;
}

export function isPersonalizeOpen() {
  return Boolean(modalBackdrop && !modalBackdrop.hidden);
}

function emitChange() {
  try {
    hooks.onChange?.();
  } catch {
    /* 回调异常不影响弹窗 */
  }
}

async function refreshLlmStatus() {
  try {
    const res = await fetch('/api/llm-status');
    const data = await res.json();
    if (res.ok && data && data.ok) {
      llmStatus = {
        configured: Boolean(data.configured),
        model: data.model || '',
        protocol: data.protocol || '',
        baseUrl: data.baseUrl || '',
      };
    }
  } catch {
    /* 保留上一次状态 */
  }
  updateLlmSection();
  emitChange();
}

function styleButtonsHtml() {
  return STYLE_IDS.map((id) => {
    const preset = STYLE_PRESETS[id];
    const active = state.style === id;
    return `
      <button class="pz-style-btn${active ? ' is-active' : ''}" type="button" role="radio" aria-checked="${active}" data-style="${id}">
        <span class="pz-style-name">${escapeHtml(preset.label)}</span>
        <span class="pz-style-desc">${escapeHtml(preset.desc)}</span>
      </button>`;
  }).join('');
}

function modalHtml() {
  const counts = corpusCounts(state.corpus);
  const hasCorpus = corpusHasContent(state.corpus);
  return `
    <div class="pz">
      <div class="pz-head">
        <span class="page-kicker">个性化 · 风格与语料</span>
        <h2 id="personalizeTitle">让参考译文更贴合场合与说话者。</h2>
        <p class="pz-lead">选择场合风格、上传个人语料，并根据说话者语速与表达自动微调译文。设置只保存在本浏览器。</p>
      </div>

      <section class="pz-section" aria-labelledby="pzStyleTitle">
        <h3 id="pzStyleTitle">场合风格</h3>
        <div class="pz-styles" role="radiogroup" aria-label="场合风格">
          ${styleButtonsHtml()}
        </div>
        <label class="pz-field" for="pzToneNote">
          <span>个人偏好（可选）</span>
          <textarea id="pzToneNote" rows="2" maxlength="240" placeholder="例如：偏好短句、多用主动语态、保留英文缩写…">${escapeHtml(state.toneNote)}</textarea>
        </label>
        <label class="check-inline pz-toggle">
          <input type="checkbox" id="pzSpeakerAdaptive" ${state.speakerAdaptive ? 'checked' : ''}>
          <span>根据说话者语速与表达自动微调当前风格</span>
        </label>
        <div class="pz-speaker" id="pzSpeaker"></div>
      </section>

      <section class="pz-section" aria-labelledby="pzCorpusTitle">
        <h3 id="pzCorpusTitle">个人语料库</h3>
        <p class="pz-hint">支持 .txt / .md / .csv / .tsv / .json：平行句对（原文、译文 两列）、术语表（术语 = 偏好译法 或 两列）或普通文本。解析在浏览器本地完成，不上传文件；最多保留 ${MAX_TERMS} 条术语、${MAX_PAIRS} 条句对、${MAX_TEXT_LINES} 行文本。</p>
        <div class="pz-upload-row">
          <input type="file" id="pzCorpusFile" accept=".txt,.md,.csv,.tsv,.json" multiple hidden>
          <button class="btn btn-amber pz-upload-btn" type="button" id="pzUploadBtn">选择语料文件</button>
          <button class="link-btn pz-clear-btn" type="button" id="pzCorpusClear" ${hasCorpus ? '' : 'disabled'}>清除语料库</button>
          <span class="pz-muted">单个文件不超过 ${Math.round(MAX_CORPUS_FILE_BYTES / 1024)} KB</span>
        </div>
        <div id="pzCorpusSummary" class="pz-corpus-summary"></div>
      </section>

      <section class="pz-section" aria-labelledby="pzLlmTitle">
        <h3 id="pzLlmTitle">模型服务与隐私</h3>
        <div id="pzLlmStatus" class="pz-llm-status"></div>
        <p class="pz-hint">个性化改写由本机服务器转发到已配置的大模型接口（API Key 只保存在本机环境变量或项目目录外的配置文件中，不进入浏览器、不随项目提交）。未配置或调用失败时自动显示基础译文。改写时会把当前句子、基准译文、场合风格、个人偏好、与当前句相关的术语 / 例句以及说话者特征发送给模型服务；请勿处理涉密内容。</p>
      </section>

      <div class="pz-foot">
        <span class="pz-note">基础翻译仍由本机 /api/translate 提供；个性化改写是可选的。</span>
        <button class="btn btn-primary" type="button" id="pzDone">完成</button>
      </div>
    </div>`;
}

function updateStyleButtons() {
  if (!contentEl) return;
  for (const btn of contentEl.querySelectorAll('[data-style]')) {
    const active = btn.dataset.style === state.style;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  }
}

function updateCorpusSection() {
  if (!contentEl) return;
  const host = $('#pzCorpusSummary', contentEl);
  if (!host) return;
  const counts = corpusCounts(state.corpus);
  const has = corpusHasContent(state.corpus);
  const clearBtn = $('#pzCorpusClear', contentEl);
  if (clearBtn) clearBtn.disabled = !has;
  let html = '';
  if (!has && importMessages.length === 0) {
    html = `<p class="pz-empty">还没有上传语料。也可以直接使用内置术语库。</p>`;
  } else {
    const previewTerms = state.corpus.terms.slice(0, 8).map((t) => `<span class="pz-chip">${escapeHtml(t.source)} → ${escapeHtml(t.target)}</span>`).join('');
    const previewPairs = state.corpus.pairs.slice(0, 2).map((p) => `<li><span lang="en">${escapeHtml(p.source)}</span><span class="pz-pair-arrow">→</span><span>${escapeHtml(p.target)}</span></li>`).join('');
    html = `
      <div class="pz-corpus-counts">
        <span class="pz-chip">文件 ${counts.files}</span>
        <span class="pz-chip">术语 ${counts.terms}</span>
        <span class="pz-chip">句对 ${counts.pairs}</span>
        <span class="pz-chip">文本 ${counts.textLines} 行</span>
      </div>
      ${previewTerms ? `<div class="pz-term-preview">${previewTerms}</div>` : ''}
      ${previewPairs ? `<ul class="pz-pair-preview">${previewPairs}</ul>` : ''}`;
  }
  if (importMessages.length) {
    html += `<ul class="pz-import-list">${importMessages
      .map((m) =>
        m.ok
          ? `<li><b>${escapeHtml(m.name)}</b> <span class="pz-ok">已导入</span> <span class="pz-muted">术语 ${m.terms} · 句对 ${m.pairs} · 文本 ${m.textLines}</span>${m.warnings?.length ? `<span class="pz-warn">${escapeHtml(m.warnings.join(' '))}</span>` : ''}</li>`
          : `<li><b>${escapeHtml(m.name)}</b> <span class="pz-warn">${escapeHtml(m.message || '解析失败')}</span></li>`,
      )
      .join('')}</ul>`;
  }
  host.innerHTML = html;
}

function updateSpeakerSection() {
  if (!contentEl) return;
  const host = $('#pzSpeaker', contentEl);
  if (!host) return;
  const profile = hooks.getSpeakerProfile?.();
  if (!profile || !profile.samples) {
    host.innerHTML = `<p class="pz-muted">实时麦克风模式下会统计语速与表达；当前还没有样本。</p>`;
    return;
  }
  const rateText = profile.ratePerMin != null
    ? (profile.language === 'zh-CN' ? `语速 ${profile.ratePerMin} 字/分` : `语速 ${profile.ratePerMin} 词/分`)
    : '语速待观察';
  const avgText = profile.language === 'zh-CN' ? `平均句长 ${profile.avgSentenceLength} 字` : `平均句长 ${profile.avgSentenceLength} 词`;
  const hints = state.speakerAdaptive ? adaptationHints(profile) : [];
  host.innerHTML = `
    <div class="pz-speaker-grid">
      <span class="pz-chip">样本 ${profile.samples} 句</span>
      <span class="pz-chip">${escapeHtml(rateText)}</span>
      <span class="pz-chip">${escapeHtml(RATE_LABELS[profile.rateLabel] || RATE_LABELS.unknown)}</span>
      <span class="pz-chip">${escapeHtml(EXPRESSION_LABELS[profile.expression] || EXPRESSION_LABELS.unknown)}</span>
      <span class="pz-chip">${escapeHtml(avgText)}</span>
      <span class="pz-chip">口头语 ${profile.fillers} 次</span>
    </div>
    ${state.speakerAdaptive
      ? (hints.length
        ? `<ul class="pz-hints">${hints.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}</ul>`
        : `<p class="pz-muted">继续说话后会根据语速与表达给出微调建议。</p>`)
      : `<p class="pz-muted">已关闭自动微调：只使用所选场合风格与个人语料。</p>`}`;
}

function updateLlmSection() {
  if (!contentEl) return;
  const host = $('#pzLlmStatus', contentEl);
  if (!host) return;
  if (llmStatus.configured) {
    host.innerHTML = `<span class="pz-badge is-ok">已配置</span> <b>${escapeHtml(llmStatus.model || 'LLM')}</b> <span class="pz-muted">(${escapeHtml(llmStatus.protocol || 'openai')})</span>`;
  } else {
    host.innerHTML = `<span class="pz-badge is-warn">未配置</span> <span>当前使用基础译文。配置环境变量或 ~/.termpilot-llm.json 后重启 npm start，详见 <code>docs/personalization.md</code>。</span>`;
  }
}

function renderModal() {
  if (!contentEl) return;
  contentEl.innerHTML = modalHtml();
  updateCorpusSection();
  updateSpeakerSection();
  updateLlmSection();
}

export function refreshPersonalizeLive() {
  if (!isPersonalizeOpen()) return;
  updateSpeakerSection();
}

export function openPersonalize() {
  if (!modalBackdrop) return;
  lastTrigger = document.activeElement;
  if (!isPersonalizeOpen()) {
    modalBackdrop.hidden = false;
    document.body.classList.add('modal-open');
    renderModal();
    refreshLlmStatus();
    modalDialog?.focus?.();
  } else {
    updateSpeakerSection();
  }
}

export function closePersonalize() {
  if (!modalBackdrop || modalBackdrop.hidden) return;
  modalBackdrop.hidden = true;
  document.body.classList.remove('modal-open');
  if (lastTrigger && typeof lastTrigger.focus === 'function') lastTrigger.focus();
  lastTrigger = null;
}

function focusableIn(root) {
  return Array.from(
    root.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
  ).filter((node) => !node.disabled && node.offsetParent !== null);
}

function onModalKeydown(event) {
  if (!isPersonalizeOpen()) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    closePersonalize();
    return;
  }
  if (event.key !== 'Tab') return;
  const items = focusableIn(modalDialog);
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement === modalDialog)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

async function handleFiles(fileList) {
  const files = Array.from(fileList || []);
  if (files.length === 0) return;
  const messages = [];
  let changed = false;
  for (const file of files) {
    if (file.size > MAX_CORPUS_FILE_BYTES) {
      messages.push({ ok: false, name: file.name, message: `文件超过 ${Math.round(MAX_CORPUS_FILE_BYTES / 1024)} KB，已跳过。` });
      continue;
    }
    let text = '';
    try {
      text = await file.text();
    } catch {
      messages.push({ ok: false, name: file.name, message: '无法读取该文件。' });
      continue;
    }
    const parsed = parseCorpusFile(file.name, text);
    if (!parsed.ok) {
      messages.push({ ok: false, name: file.name, message: parsed.warnings.join(' ') || '解析失败，未识别出内容。' });
      continue;
    }
    state.corpus = mergeCorpus(state.corpus, parsed);
    changed = true;
    messages.push({
      ok: true,
      name: file.name,
      terms: parsed.terms.length,
      pairs: parsed.pairs.length,
      textLines: parsed.textLines.length,
      warnings: parsed.warnings,
    });
  }
  importMessages = messages;
  if (changed) {
    saveState();
    emitChange();
  }
  updateCorpusSection();
}

function bindModal() {
  modalBackdrop = $('#personalizeModal');
  if (!modalBackdrop) return;
  modalDialog = $('.modal', modalBackdrop);
  contentEl = $('#personalizeContent', modalBackdrop);
  const closeBtn = $('#personalizeClose', modalBackdrop);
  closeBtn?.addEventListener('click', closePersonalize);
  modalBackdrop.addEventListener('mousedown', (event) => {
    if (event.target === modalBackdrop) closePersonalize();
  });
  contentEl.addEventListener('click', (event) => {
    const styleBtn = event.target.closest('[data-style]');
    if (styleBtn) {
      const next = styleBtn.dataset.style;
      if (STYLE_PRESETS[next] && state.style !== next) {
        state.style = next;
        saveState();
        updateStyleButtons();
        updateSpeakerSection();
        emitChange();
      }
      return;
    }
    if (event.target.closest('#pzDone')) {
      closePersonalize();
      return;
    }
    if (event.target.closest('#pzUploadBtn')) {
      $('#pzCorpusFile', contentEl)?.click();
      return;
    }
    if (event.target.closest('#pzCorpusClear')) {
      if (!corpusHasContent(state.corpus)) return;
      state.corpus = EMPTY_CORPUS();
      importMessages = [];
      saveState();
      updateCorpusSection();
      emitChange();
    }
  });
  contentEl.addEventListener('change', (event) => {
    if (event.target.id === 'pzCorpusFile') {
      const input = event.target;
      const files = input.files;
      handleFiles(files).finally(() => {
        input.value = '';
      });
      return;
    }
    if (event.target.id === 'pzSpeakerAdaptive') {
      state.speakerAdaptive = Boolean(event.target.checked);
      saveState();
      updateSpeakerSection();
      emitChange();
    }
  });
  contentEl.addEventListener('input', (event) => {
    if (event.target.id === 'pzToneNote') {
      state.toneNote = String(event.target.value || '').slice(0, 240);
      saveState();
      emitChange();
    }
  });
  document.addEventListener('keydown', onModalKeydown);
}

export function initPersonalize(callbacks = {}) {
  if (initialized) return;
  initialized = true;
  hooks = { ...hooks, ...callbacks };
  state = loadState();
  bindModal();
  refreshLlmStatus();
}
