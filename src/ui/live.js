/**
 * 实时同传：场景切换、模拟实时播放、术语提示面板、实时麦克风与快捷键。
 */
import { GLOSSARY, GLOSSARY_BY_ID, DOMAINS } from '../../data/glossary.js';
import { SCENARIOS, TED_SCENARIO } from '../../data/scenarios.js';
import { createMatcher } from '../core/matcher.js';
import { buildTimeline, stateAt } from '../core/timeline.js';
import { buildTranscriptSchema, SIM_LAG_TRANSCRIPT, SIM_LAG_PROMPT, PROMPT_LATENCY_MS } from '../core/schema.js';
import { buildHotwords, hotwordStats } from '../core/hotwords.js';
import { createPlayback } from '../engines/playback.js';
import { createSpeechEngine, getSpeechSupport } from '../engines/speech.js';
import {
  $, $$, escapeHtml, icons, formatTime, formatEta, formatDuration, difficultyDots, domainSlug, prefersReducedMotion,
} from './helpers.js';
import { openTermDetail, isTermDetailOpen } from './term-detail.js';
import {
  STYLE_PRESETS,
  analyzeSpeaker,
  buildPersonalizationPayload,
  corpusCounts,
  isPersonalizationActive,
} from '../core/personalization.js';
import {
  initPersonalize,
  openPersonalize,
  isPersonalizeOpen,
  getPersonalizationState,
  getLlmStatus,
  refreshPersonalizeLive,
} from './personalize.js';
import { getLocale } from '../i18n.js';

const matcher = createMatcher(GLOSSARY);
const TIMELINES = new Map(SCENARIOS.map((sc) => [sc.id, buildTimeline(sc, matcher)]));
const HOTWORDS = buildHotwords(GLOSSARY);
const HOTWORD_STATS = hotwordStats(HOTWORDS);
const RATES = [0.75, 1, 1.25, 1.5];

// 模拟实时管线的固定延迟（SIM_LAG_TRANSCRIPT / SIM_LAG_PROMPT）定义在 src/core/schema.js
const PROMPT_MODES = {
  compact: { label: '简洁', profile: '简洁提示', history: 3 },
  standard: { label: '标准', profile: '标准提示', history: 8 },
  detailed: { label: '详细', profile: '详细提示', history: 12 },
};

// 麦克风识别语言与参考译文方向：English → 中文（zh-CN / zh-TW）或 中文（普通话）→ English
const MIC_LANG_KEY = 'termpilot.micLang';
const MIC_LANGS = {
  'en-US': { id: 'en-US', direction: 'en-zh', source: 'en', label: '英语 → 中文' },
  'zh-CN': { id: 'zh-CN', direction: 'zh-en', source: 'zh-CN', label: '中文 → English' },
};
const MIC_LANG_IDS = Object.keys(MIC_LANGS);

function getMicDir(lang = 'en-US') {
  return MIC_LANGS[lang] || MIC_LANGS['en-US'];
}

function loadSelectedMicLang() {
  try {
    const saved = localStorage.getItem(MIC_LANG_KEY);
    if (MIC_LANGS[saved]) return saved;
  } catch {
    /* 隐私模式等场景忽略 */
  }
  return 'en-US';
}

function saveSelectedMicLang(lang) {
  try {
    localStorage.setItem(MIC_LANG_KEY, lang);
  } catch {
    /* 隐私模式等场景忽略 */
  }
}

let selectedMicLang = 'en-US';

const STAGE_LABELS = {
  idle: '待机',
  playing: '转写中',
  paused: '已暂停',
  ended: '演示结束',
  mic: '实时聆听中',
};

let root = null;
let els = {};
let audioEl = null;
let playback = null;
let activeScenario = TED_SCENARIO;
let timeline = null;
let lastState = null;
let lastPromptState = null;

const ui = {
  playing: false,
  mode: 'sim', // 'sim' | 'mic'
  showZh: true,
  autoFollow: true,
  rightTab: 'live',
  pinnedTermId: null,
  rightQuery: '',
  rightDomain: 'all',
  rightClipOnly: false,
  shortcutsOpen: false,
  speed: 1,
  volume: 1,
  muted: false,
  lastVolume: 1,
  scrubbing: false,
  promptMode: 'standard',
  focus: false,
  savedPromptMode: 'standard',
  transcriptFloor: 0,
  transcriptRawTime: 0,
  stagePlayKey: '',
};

let sentenceNodes = [];
let sentenceSigs = [];
let markerNodes = [];
let lastActiveIndex = null;
let ignoreScrollUntil = 0;
let summaryKey = '';
let panelCache = { spot: '', ahead: '', history: '' };
let toastTimer = null;
let shortcutsBound = false;
let linkedTimer = null;
let panelHistoryLimit = 8;

const mic = {
  state: 'idle',
  lang: 'en-US',
  speakerLang: 'en',
  interim: '',
  finals: [],
  hits: [],
  currentTermId: null,
  utteranceTermIds: new Set(),
  startedAt: 0,
  startedAtWall: 0,
  firstResultMs: null,
  engine: null,
  lastUiLatencyMs: 0,
  speakerSamples: [],
  utteranceStartedAt: null,
  lastFinalAt: 0,
};

/* ───────────────────────────── DOM ───────────────────────────── */

function template() {
  return `
    <div class="live-head">
      <div class="scenario-tabs" role="tablist" aria-label="演示场景">
        ${SCENARIOS.map((sc) => `
          <button class="scenario-tab" type="button" role="tab" data-scenario="${sc.id}" data-kind="${sc.kind}" data-region="${sc.region || 'intl'}" aria-selected="false">
            <span class="tab-dot" aria-hidden="true"></span>${escapeHtml(sc.shortLabel)}
          </button>`).join('')}
      </div>
      <div class="live-actions">
        <div class="prompt-mode" role="group" aria-label="提示模式">
          <span class="pm-label">提示模式</span>
          <div class="pm-options">
            ${Object.entries(PROMPT_MODES).map(([key, m]) => `<button class="pm-btn" type="button" data-prompt-mode="${key}" aria-pressed="${key === 'standard'}" title="${key === 'compact' ? '只看缩写/英文与中英译名，降低认知负荷' : key === 'standard' ? '默认：译名 + 定义 + 变体 + 前瞻' : '增加例句与完整来源，适合复盘'}">${m.label}</button>`).join('')}
          </div>
        </div>
        <span class="divider" aria-hidden="true"></span>
        <label class="switch" title="句子结束后显示中文参考译文；跟会时不会提前显示">
          <input type="checkbox" id="zhToggle" checked>
          <span class="switch-track" aria-hidden="true"></span>
          <span>参考译文</span>
        </label>
        <span class="divider" aria-hidden="true"></span>
        <label class="mic-lang-field" title="麦克风识别语言与参考译文方向">
          <span class="mic-lang-label">语言</span>
          <select id="micLang" class="select-field mic-lang-select" aria-label="麦克风识别语言与参考译文方向">
            ${MIC_LANG_IDS.map((id) => `<option value="${id}">${MIC_LANGS[id].label}</option>`).join('')}
          </select>
        </label>
        <button class="btn btn-mic" type="button" id="micBtn" title="实时麦克风 · Web Speech API（Chrome / Edge）" aria-label="开始聆听（实时麦克风）">
          ${icons.mic}<span id="micBtnLabel">开始聆听</span>
        </button>
        <button class="btn btn-personalize" type="button" id="personalizeBtn" title="个性化：场合风格、个人语料与说话者适配" aria-haspopup="dialog" aria-label="个性化设置">
          <span id="personalizeBtnLabel">个性化</span>
        </button>
        <button class="btn btn-focus" type="button" id="focusBtn" aria-pressed="false" title="专注演示：切换简洁提示并隐藏次要控件（快捷键 F）">
          <span id="focusBtnLabel">专注演示</span>
        </button>
      </div>
    </div>
    <div class="session-line" id="sessionLine"></div>
    <div class="mic-banner" id="micBanner" hidden></div>
    <div class="console" id="console">
      <div class="console-grid">
        <section class="stage" aria-label="实时转写">
          <div class="stage-head">
            <div class="stage-head-left">
              <span class="stage-title">实时转写</span>
              <span class="status-pill" id="statusPill" data-state="idle"><span class="s-dot" aria-hidden="true"></span><span id="statusText">待机</span></span>
              <button class="btn btn-amber btn-sm stage-play-btn" id="stagePlayBtn" type="button" title="播放 / 暂停（空格）">${icons.play}<span id="stagePlayLabel">播放</span></button>
            </div>
            <div class="stage-head-right">
              <span class="hotword-chip" id="hotwordChip" title="热词注入：术语库 ${GLOSSARY.length} 条术语展开为 ${HOTWORD_STATS.hotwords} 个词形（英文全称、缩写、变体），模拟匹配直接复用同一词表；接入 ASR 时作为 hotwords / initial_prompt，当前尚未接入真实 ASR。"><i aria-hidden="true"></i><span class="hw-full">热词注入 ${GLOSSARY.length} 条 · ${HOTWORD_STATS.hotwords} 词形</span><span class="hw-short">热词 ${GLOSSARY.length} 条</span></span>
              <span class="latency-chip" id="latencyChip" title="模拟实时：真实音频时间轴 + 固定 1.2 秒转写延迟 + 0.3 秒提示延迟，用于演示流式 ASR 效果；不是真实 ASR 模型。"><i aria-hidden="true"></i><span id="latencyText"><span class="lat-full">模拟实时 · 转写 1.2s · 提示 0.3s</span><span class="lat-short">模拟实时</span></span></span>
              <span class="stage-lang" id="stageLang">英语 → 中文</span>
            </div>
          </div>
          <div class="transcript-scroll" id="transcriptScroll" tabindex="0" aria-label="转写内容">
            <div class="transcript-inner" id="transcriptInner">
              <div class="transcript-empty" id="transcriptEmpty"></div>
              <div class="stream-waiting" id="streamWaiting" hidden><span class="stream-spinner" aria-hidden="true"></span><span><b>正在接收音频流…</b> 首句约 1.2 秒后出现（模拟转写延迟）。</span></div>
              <div id="sentences"></div>
              <div id="summarySlot" hidden></div>
              <div id="micLines" hidden></div>
            </div>
          </div>
          <button class="go-live" id="goLiveBtn" type="button" hidden>${icons.arrowDown}<span>回到最新</span></button>
        </section>

        <aside class="term-panel" aria-label="术语提示">
          <div class="panel-tabs" role="tablist" aria-label="术语提示视图">
            <button class="panel-tab" type="button" role="tab" data-panel="live" aria-selected="true">实时提示</button>
            <button class="panel-tab" type="button" role="tab" data-panel="glossary" aria-selected="false">术语库 <span class="count">${GLOSSARY.length} 条</span></button>
          </div>
          <div class="panel-body" id="panelBody">
            <div id="panelLive" class="panel-live">
              <div id="spotSlot"></div>
              <div class="recent-strip" id="recentStrip" aria-label="最近术语"></div>
              <div class="panel-section panel-section-ahead" id="aheadSection">
                <div class="panel-section-head"><span>接下来</span><span class="hint">前瞻 · 不剧透句子</span></div>
                <div class="ahead-list" id="aheadList"></div>
              </div>
              <div class="panel-section panel-section-history">
                <div class="panel-section-head"><span>已出现</span><span class="hint" id="historyHint"></span></div>
                <div class="history-list" id="historyList"></div>
              </div>
            </div>
            <div id="panelGlossary" hidden>
              <div class="glossary-tools">
                <div class="search-field">
                  ${icons.search}
                  <input id="panelSearch" type="search" placeholder="搜索英文、缩写、中文或变体" autocomplete="off" aria-label="搜索术语">
                </div>
                <div class="filter-row">
                  <select id="panelDomain" class="select-field" aria-label="按领域筛选">
                    <option value="all">全部领域</option>
                    ${DOMAINS.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('')}
                  </select>
                  <label class="check-inline"><input type="checkbox" id="panelClipOnly"> 仅演示音频</label>
                </div>
              </div>
              <div class="panel-result-count" id="panelCount"></div>
              <div class="panel-term-list" id="panelTermList"></div>
              <div style="margin-top:12px;padding:0 4px">
                <a class="link-btn" href="#/glossary" data-route="glossary">打开完整术语库</a>
              </div>
            </div>
          </div>
          <div class="profile-bar" id="profileBar" aria-label="当前译员 Profile">
            <span class="profile-avatar" aria-hidden="true">A</span>
            <span class="profile-main">
              <span class="profile-name">译员 A（演示）</span>
              <span class="profile-sub">EN → 普通话 · 可定制提示</span>
            </span>
            <span class="profile-mode" id="profileMode">标准提示</span>
          </div>
        </aside>
      </div>

      <div class="transport" id="transport" aria-label="播放控制">
        <div class="transport-left">
          <button class="icon-btn" id="restartBtn" type="button" aria-label="从头重播" title="从头重播 (R)">${icons.restart}</button>
          <button class="play-btn" id="playBtn" type="button" aria-label="播放" title="播放 / 暂停 (空格)">${icons.play}</button>
          <button class="icon-btn" id="backBtn" type="button" aria-label="后退 5 秒" title="后退 5 秒 (←)">${icons.back5}</button>
          <button class="icon-btn" id="forwardBtn" type="button" aria-label="前进 5 秒" title="前进 5 秒 (→)">${icons.forward5}</button>
        </div>
        <div class="transport-mid">
          <div class="progress-wrap">
            <div class="term-markers" id="termMarkers" aria-hidden="true"></div>
            <input class="progress-range" id="progressRange" type="range" min="0" max="130" step="0.01" value="0" aria-label="播放进度">
          </div>
          <div class="transport-meta">
            <span class="timecode"><b id="timeNow">00:00</b><span class="sep">/</span><span id="timeTotal">00:00</span></span>
            <span class="transport-hint">空格 播放 · ←/→ 5 秒 · R 重播 · 1–4 倍速</span>
          </div>
        </div>
        <div class="transport-right">
          <div class="volume-group" role="group" aria-label="音量" title="听不到声音？请检查 Mac 声音输出设备（蓝牙耳机或扬声器）与音量，以及 Safari 标签页是否被静音">
            <button class="icon-btn vol-btn" id="muteBtn" type="button" aria-label="静音" title="静音 / 取消静音 (V)">${icons.volume}</button>
            <input class="volume-range" id="volumeRange" type="range" min="0" max="1" step="0.05" value="1" aria-label="音量">
          </div>
          <div class="speed-group" role="group" aria-label="播放速度" title="播放速度（快捷键 1–4）">
            <span class="speed-label" aria-hidden="true">倍速</span>
            ${RATES.map((r) => `<button class="speed-btn" type="button" data-rate="${r}" aria-pressed="${r === 1}">${r}×</button>`).join('')}
          </div>
          <button class="shortcut-btn" type="button" id="shortcutBtn" aria-expanded="false">快捷键</button>
        </div>
      </div>

      <div class="shortcuts-pop" id="shortcutsPop" hidden>
        <h4>键盘快捷键</h4>
        <dl>
          <dt><kbd>空格</kbd></dt><dd>播放 / 暂停</dd>
          <dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>后退 / 前进 5 秒</dd>
          <dt><kbd>R</kbd></dt><dd>从头重播</dd>
          <dt><kbd>1</kbd>–<kbd>4</kbd></dt><dd>0.75× / 1× / 1.25× / 1.5×</dd>
          <dt><kbd>T</kbd></dt><dd>显示 / 隐藏参考译文</dd>
          <dt><kbd>M</kbd></dt><dd>开始 / 停止聆听（实时麦克风）</dd>
          <dt><kbd>F</kbd></dt><dd>专注演示开 / 关</dd>
          <dt><kbd>V</kbd></dt><dd>静音 / 取消静音</dd>
          <dt><kbd>Esc</kbd></dt><dd>关闭弹窗或快捷键说明</dd>
        </dl>
        <p class="shortcuts-tip">听不到声音？请依次检查：① Mac 控制中心里的声音输出设备（蓝牙耳机 / MacBook 扬声器）与音量；② Safari 标签页右键检查是否被静音；③ 播放条右侧的扬声器图标与音量滑杆。<br><a id="rawAudioLink" href="assets/audio/ted-sal-khan-ai-education.m4a" target="_blank" rel="noopener">在新标签页直接打开当前音频</a></p>
      </div>
    </div>
  `;
}

/* ───────────────────────────── Toast ───────────────────────────── */

function showToast(message, type = 'info', duration = 3800) {
  const toast = $('#toast');
  if (!toast) return;
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.remove('is-warn', 'is-ok');
  if (type === 'warn') toast.classList.add('is-warn');
  if (type === 'ok') toast.classList.add('is-ok');
  toast.classList.add('is-visible');
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), duration);
}

/* ───────────────────────────── Status & transport ───────────────────────────── */

function deriveStatus() {
  if (ui.mode === 'mic') {
    return { key: 'mic', text: mic.state === 'starting' ? '正在启动麦克风' : '实时聆听中' };
  }
  if (!lastState) return { key: 'idle', text: STAGE_LABELS.idle };
  if (lastState.ended) return { key: 'ended', text: STAGE_LABELS.ended };
  if (ui.playing) return { key: 'playing', text: STAGE_LABELS.playing };
  if (lastState.time > 0.02) return { key: 'paused', text: STAGE_LABELS.paused };
  return { key: 'idle', text: STAGE_LABELS.idle };
}

function updateStatus() {
  const s = deriveStatus();
  els.statusPill.dataset.state = s.key;
  els.statusText.textContent = s.text;
}

function updateVolumeUI() {
  if (!els.muteBtn) return;
  const silent = ui.muted || ui.volume === 0;
  els.muteBtn.innerHTML = silent ? icons.volumeOff : icons.volume;
  els.muteBtn.setAttribute('aria-label', silent ? '取消静音' : '静音');
  els.muteBtn.title = silent ? '取消静音 (V)' : '静音 (V)';
  els.muteBtn.classList.toggle('is-muted', silent);
  els.volumeRange.value = String(ui.volume);
  els.volumeRange.style.setProperty('--vol', `${Math.round(ui.volume * 100)}%`);
  els.volumeRange.setAttribute('aria-valuetext', `${Math.round(ui.volume * 100)}%`);
}

function setVolumeValue(value) {
  const v = Math.min(1, Math.max(0, Number(value) || 0));
  const wasMuted = ui.muted;
  ui.volume = v;
  if (v > 0) {
    ui.lastVolume = v;
    if (ui.muted) {
      ui.muted = false;
      playback.setMuted(false);
    }
  }
  playback.setVolume(v);
  if (wasMuted && v > 0 && ui.mode === 'sim') showToast(`声音已开启 · 音量 ${Math.round(v * 100)}%`, 'ok', 1600);
  updateVolumeUI();
}

function toggleMute() {
  const silent = ui.muted || ui.volume === 0;
  if (silent) {
    ui.muted = false;
    playback.setMuted(false);
    if (ui.volume === 0) {
      ui.volume = ui.lastVolume || 0.7;
      playback.setVolume(ui.volume);
    }
    if (ui.mode === 'sim') showToast(`声音已开启 · 音量 ${Math.round(ui.volume * 100)}%`, 'ok', 1800);
  } else {
    ui.muted = true;
    playback.setMuted(true);
    showToast('已静音。再次点击扬声器图标或按 V 恢复声音。', 'info', 2200);
  }
  updateVolumeUI();
}

function currentPromptState() {
  return lastPromptState || lastState;
}

function updatePromptModeUI() {
  $$('.pm-btn', root).forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.promptMode === ui.promptMode));
  });
  const mode = PROMPT_MODES[ui.promptMode] || PROMPT_MODES.standard;
  if (els.profileMode) els.profileMode.textContent = mode.profile;
  panelHistoryLimit = mode.history;
}

function setPromptMode(mode) {
  if (!PROMPT_MODES[mode] || ui.promptMode === mode) return;
  ui.promptMode = mode;
  updatePromptModeUI();
  resetPanelCaches();
  renderLivePanel(currentPromptState());
  els.panelBody.scrollTop = 0;
  showToast(`提示模式：${PROMPT_MODES[mode].label}`, 'info', 1500);
}

function updateFocusUI() {
  if (!els.focusBtn) return;
  root.classList.toggle('is-focus', ui.focus);
  els.focusBtn.setAttribute('aria-pressed', String(ui.focus));
  if (els.focusBtnLabel) els.focusBtnLabel.textContent = ui.focus ? '退出专注' : '专注演示';
}

function updatePersonalizationUI() {
  if (!els.personalizeBtn) return;
  const personal = getPersonalizationState();
  const active = isPersonalizationActive(personal, personal.corpus);
  els.personalizeBtn.classList.toggle('is-active', active);
  els.personalizeBtn.setAttribute('aria-label', active ? '个性化设置（已启用）' : '个性化设置');
}

/** 专注演示：切到简洁提示并隐藏次要控件，减少 90 秒评审 / 录屏时的视觉干扰 */
function setFocusMode(next) {
  const want = Boolean(next);
  if (want === ui.focus) return;
  if (want) {
    ui.savedPromptMode = ui.promptMode;
    ui.focus = true;
    if (ui.rightTab !== 'live') setRightTab('live');
    updateFocusUI();
    if (ui.promptMode !== 'compact') setPromptMode('compact');
    showToast('专注演示：简洁提示 + 隐藏次要控件；再点一次或按 F 退出', 'info', 2400);
  } else {
    ui.focus = false;
    updateFocusUI();
    const restore = ui.savedPromptMode || 'standard';
    if (ui.promptMode !== restore) setPromptMode(restore);
    showToast('已退出专注演示', 'info', 1500);
  }
}

function updateLatencyChip() {
  if (!els.latencyChip) return;
  const inMic = ui.mode === 'mic';
  els.latencyChip.classList.toggle('is-mic', inMic);
  els.latencyText.innerHTML = inMic
    ? '<span class="lat-full">实时麦克风 · 延迟取决于浏览器</span><span class="lat-short">实时麦克风</span>'
    : `<span class="lat-full">模拟实时 · 转写 ${SIM_LAG_TRANSCRIPT.toFixed(1)}s · 提示 ${SIM_LAG_PROMPT.toFixed(1)}s</span><span class="lat-short">模拟实时</span>`;
  els.latencyChip.title = inMic
    ? '实时麦克风使用浏览器 Web Speech API，延迟与准确率取决于浏览器、网络与麦克风。'
    : '模拟实时：真实音频时间轴 + 固定 1.2 秒转写延迟 + 0.3 秒提示延迟，用于演示流式 ASR 效果；不是真实 ASR 模型。';
}

function updateStageLang() {
  if (!els.stageLang) return;
  const dir = ui.mode === 'mic' ? getMicDir(mic.lang) : getMicDir('en-US');
  const key = ui.mode === 'mic' ? dir.id : 'sim-en-zh';
  if (els.stageLang.dataset.dir === key) return;
  els.stageLang.dataset.dir = key;
  els.stageLang.textContent = dir.label;
}

function updateStagePlayBtn(rawTime = 0, ended = false) {
  if (!els.stagePlayBtn) return;
  if (ui.mode === 'mic') {
    els.stagePlayBtn.hidden = true;
    return;
  }
  els.stagePlayBtn.hidden = false;
  let key;
  let label;
  let icon;
  if (ui.playing) {
    key = 'pause'; label = '暂停'; icon = icons.pause;
  } else if (ended) {
    key = 'replay'; label = '重新播放'; icon = icons.restart;
  } else if (rawTime > 0.05) {
    key = 'resume'; label = '继续播放'; icon = icons.play;
  } else {
    key = 'play'; label = '播放'; icon = icons.play;
  }
  if (key === ui.stagePlayKey) return;
  ui.stagePlayKey = key;
  els.stagePlayBtn.innerHTML = `${icon}<span id="stagePlayLabel">${label}</span>`;
  els.stagePlayLabel = $('#stagePlayLabel', root);
  els.stagePlayBtn.setAttribute('aria-label', label);
}

function updateTransportControls() {
  const inMic = ui.mode === 'mic';
  const playing = ui.playing && !inMic;
  els.playBtn.innerHTML = playing ? icons.pause : icons.play;
  els.playBtn.setAttribute('aria-label', playing ? '暂停' : '播放');
  els.playBtn.disabled = inMic;
  els.restartBtn.disabled = inMic;
  els.backBtn.disabled = inMic;
  els.forwardBtn.disabled = inMic;
  els.progressRange.disabled = inMic;
  els.muteBtn.disabled = inMic;
  els.volumeRange.disabled = inMic;
  els.termMarkers.hidden = inMic;
  $$('.speed-btn', els.transport).forEach((btn) => {
    btn.setAttribute('aria-pressed', String(Number(btn.dataset.rate) === ui.speed));
    btn.disabled = inMic;
  });
  els.micBtn.classList.toggle('is-live', inMic);
  els.micBtn.innerHTML = `${inMic ? icons.stop : icons.mic}<span id="micBtnLabel">${inMic ? '停止聆听' : '开始聆听'}</span>`;
  els.micBtnLabel = $('#micBtnLabel', root);
  els.micBtn.setAttribute('aria-label', inMic ? '停止聆听（实时麦克风）' : '开始聆听（实时麦克风）');
  if (els.micLang) els.micLang.disabled = inMic;
  els.micBanner.hidden = !inMic;
  els.console.classList.toggle('is-mic', inMic);
  updateLatencyChip();
  updateStageLang();
  updateStagePlayBtn(ui.transcriptRawTime || 0, Boolean(lastState?.ended));
}

function renderTransport(state, rawTime = state.time, promptState = state) {
  const duration = timeline.duration;
  const displayTime = Math.min(Math.max(Number(rawTime) || 0, 0), duration);
  if (!ui.scrubbing) {
    els.progressRange.value = String(displayTime);
  }
  const shownTime = ui.scrubbing ? Number(els.progressRange.value) : displayTime;
  els.progressRange.style.setProperty('--fill', `${Math.min(100, Math.max(0, (shownTime / duration) * 100))}%`);
  els.timeNow.textContent = formatTime(shownTime);

  const current = promptState.currentHit;
  markerNodes.forEach((node, idx) => {
    const hit = timeline.hits[idx];
    node.classList.toggle('is-passed', hit.time <= promptState.time + 1e-9);
    const isCurrent = Boolean(current) && current.termId === hit.termId && current.sentenceIndex === hit.sentenceIndex && Math.abs(current.time - hit.time) < 1e-6;
    node.classList.toggle('is-current', isCurrent);
  });
}

/* ───────────────────────────── Rich transcript ───────────────────────────── */

function appendRich(container, text) {
  if (!text) return;
  for (const seg of matcher.segments(text)) {
    if (seg.type === 'text') {
      container.append(document.createTextNode(seg.text));
    } else {
      const term = GLOSSARY_BY_ID.get(seg.termId);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'term-token';
      btn.dataset.term = seg.termId;
      btn.textContent = seg.text;
      btn.title = `${term.en} · ${term.zhMandarin}（点击固定提示）`;
      container.append(btn);
    }
  }
}

/**
 * 逐词揭示阶段直接用整句的术语匹配结果：一旦术语的第一个词出现，
 * 就把已揭示的前缀包成同一个 term-token（.is-partial），完整揭示后变实线。
 * 这样左侧高亮与右侧卡片始终指向同一条术语，不会先误标成较短的子串。
 */
function appendRichPartial(container, text, matches) {
  let cursor = 0;
  for (const m of matches || []) {
    if (m.start >= text.length) break;
    const end = Math.min(m.end, text.length);
    if (m.start > cursor) container.append(document.createTextNode(text.slice(cursor, m.start)));
    const term = GLOSSARY_BY_ID.get(m.termId);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `term-token${m.end > text.length ? ' is-partial' : ''}`;
    btn.dataset.term = m.termId;
    btn.textContent = text.slice(m.start, end);
    btn.title = `${term.en} · ${term.zhMandarin}（点击固定提示）`;
    container.append(btn);
    cursor = end;
    if (m.end > text.length) break;
  }
  if (cursor < text.length) container.append(document.createTextNode(text.slice(cursor)));
}

function speakerLabelFor(sentence) {
  if (sentence.speakerRole && sentence.speakerRole !== '演讲者') {
    return `${sentence.speakerRole}${sentence.speaker}`;
  }
  return sentence.speaker;
}

function sentenceContent(sentence, mode, revealedText) {
  const frag = document.createDocumentFragment();
  const meta = document.createElement('div');
  meta.className = 's-meta';
  const speaker = document.createElement('span');
  speaker.className = 's-speaker';
  speaker.textContent = speakerLabelFor(sentence);
  const diff = document.createElement('span');
  diff.className = 's-diff';
  diff.title = `难度 ${sentence.difficulty} / 5`;
  diff.setAttribute('aria-label', `难度 ${sentence.difficulty} / 5`);
  diff.textContent = difficultyDots(sentence.difficulty);
  meta.append(speaker, diff);

  const en = document.createElement('p');
  en.className = 's-en';
  en.lang = 'en';
  if (mode === 'active') appendRichPartial(en, revealedText, sentence.matches);
  else appendRich(en, revealedText);

  frag.append(meta, en);

  if (mode === 'done' && ui.showZh) {
    const zh = document.createElement('p');
    zh.className = 's-zh';
    zh.lang = 'zh-CN';
    const tag = document.createElement('span');
    tag.className = 'zh-tag';
    tag.textContent = '参考';
    const refText = document.createElement('span');
    refText.className = 's-zh-text';
    refText.textContent = sentence.zh;
    zh.append(tag, refText);
    frag.append(zh);
  }
  return frag;
}

function buildSentenceShells() {
  els.sentences.innerHTML = '';
  sentenceNodes = [];
  sentenceSigs = [];
  timeline.sentences.forEach((s, i) => {
    const wrap = document.createElement('article');
    wrap.className = 'sentence';
    wrap.hidden = true;
    wrap.dataset.index = String(i);
    // 统一转写 Schema 的字段直接挂在 DOM 上：说话人、毫秒起止、术语 ID（供复盘 / 测试 / 导出复用）
    wrap.dataset.segmentId = s.id;
    wrap.dataset.speaker = s.speaker;
    wrap.dataset.startMs = String(Math.round(s.start * 1000));
    wrap.dataset.endMs = String(Math.round(s.end * 1000));
    wrap.dataset.termIds = s.hits.map((h) => h.termId).join(' ');
    wrap.setAttribute('aria-label', `第 ${i + 1} 句`);
    const time = document.createElement('span');
    time.className = 's-time';
    time.textContent = formatTime(s.start);
    const body = document.createElement('div');
    body.className = 's-body';
    wrap.append(time, body);
    els.sentences.append(wrap);
    sentenceNodes.push({ wrap, time, body });
    sentenceSigs.push('');
  });
}

function buildMarkers() {
  els.termMarkers.innerHTML = '';
  markerNodes = [];
  timeline.hits.forEach((hit, idx) => {
    const term = GLOSSARY_BY_ID.get(hit.termId);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'term-marker';
    btn.tabIndex = -1;
    btn.style.left = `${(hit.time / timeline.duration) * 100}%`;
    btn.title = `${formatTime(hit.time)} · ${term.en}（${term.zhMandarin}）`;
    btn.setAttribute('aria-label', `跳到 ${formatTime(hit.time)} 的术语 ${term.en}`);
    btn.addEventListener('click', () => {
      ui.autoFollow = true;
      seekTo(hit.time);
    });
    els.termMarkers.append(btn);
    markerNodes.push(btn);
  });
}

function updateSentences(state) {
  const total = timeline.sentences.length;
  for (let i = 0; i < total; i += 1) {
    const s = timeline.sentences[i];
    const node = sentenceNodes[i];
    let sig;
    let mode = 'hidden';
    if (i < state.completedCount) {
      mode = 'done';
      sig = `done|${ui.showZh ? 'zh' : 'nozh'}`;
    } else if (i === state.activeIndex) {
      mode = 'active';
      sig = `active|${state.revealedCount}`;
    } else {
      sig = 'hidden';
    }
    if (sig === sentenceSigs[i]) continue;
    sentenceSigs[i] = sig;
    if (mode === 'hidden') {
      node.wrap.hidden = true;
      node.wrap.classList.remove('is-active', 'is-done');
      continue;
    }
    node.wrap.hidden = false;
    node.wrap.classList.toggle('is-active', mode === 'active');
    node.wrap.classList.toggle('is-done', mode === 'done');
    node.body.replaceChildren(sentenceContent(s, mode, mode === 'active' ? state.revealedText : s.en));
  }
}

/* ───────────────────────────── Empty state / summary ───────────────────────────── */

function renderEmptyState() {
  const sc = activeScenario;
  const tl = timeline;
  const unique = new Set(tl.hits.map((h) => h.termId)).size;
  const isHk = sc.region === 'hk';
  const eyebrow = isHk ? '香港特区政府英文演讲节选 · 真实录音' : 'TED 真实演讲节选 · 真实录音';
  const heading = isHk ? '听香港特区政府如何谈 AI 与高等教育。' : '戴上耳机，让术语提示跟着话音走。';
  const lead = isHk
    ? '2026 国际院士香港论坛行政长官视频致辞节选（1 分 53 秒）：从 AI+ 行动、香港人工智能研发院，到 InnoHK、港话通与 STEAM 人才培养。官方英文原声按时间轴逐词转写；关键术语一出现，右栏立即给出普通话与粤语（香港）译名。'
    : 'TED 真实片段按官方时间轴逐词“流式”转写；关键术语一出现，右栏立即给出普通话与粤语（香港）译名。中文参考译文只在句子结束后出现，跟会时不会提前剧透。';
  els.transcriptEmpty.innerHTML = `
    <span class="empty-eyebrow"><i></i>${eyebrow}</span>
    <h2>${heading}</h2>
    <p class="empty-lead">${lead}</p>
    <div class="empty-facts">
      <div class="empty-fact"><b>${formatTime(sc.duration)}</b><span>片段时长</span></div>
      <div class="empty-fact"><b>${tl.sentences.length}</b><span>句级片段</span></div>
      <div class="empty-fact"><b>${unique}</b><span>个术语会提示</span></div>
      <div class="empty-fact"><b>${GLOSSARY.length}</b><span>条术语库</span></div>
    </div>
    <div class="empty-cta">
      <button class="btn btn-primary" type="button" data-action="empty-play">${icons.play}<span>开始同传演示</span></button>
      <span class="empty-hint">或按 <kbd>空格</kbd> 开始 · 实时聆听需 Chrome / Edge</span>
    </div>
  `;
}

function updateEmptyVisibility(state, rawTime = 0, ended = false) {
  const playingSim = ui.mode === 'sim' && ui.playing;
  const waiting = playingSim && !ended && state.activeIndex === null && state.completedCount === 0;
  const showEmpty = ui.mode === 'sim'
    && !ui.playing
    && !ended
    && state.activeIndex === null
    && state.completedCount === 0
    && rawTime < 1.6;
  els.transcriptInner.classList.toggle('is-empty', showEmpty);
  els.transcriptEmpty.hidden = !showEmpty;
  els.streamWaiting.hidden = !waiting;
  els.sentences.hidden = showEmpty || waiting;
  if (ui.mode === 'sim') {
    els.micLines.hidden = true;
  }
}

function updateSummary(state) {
  if (ui.mode !== 'sim' || !state.ended) {
    if (summaryKey !== '') {
      summaryKey = '';
      els.summarySlot.hidden = true;
      els.summarySlot.innerHTML = '';
    }
    return;
  }
  const key = `${activeScenario.id}|${timeline.hits.length}`;
  if (summaryKey === key) return;
  summaryKey = key;
  const hits = state.hits.length ? state.hits : timeline.hits;
  const uniqueIds = [...new Set(hits.map((h) => h.termId))];
  const expected = new Set(timeline.hits.map((h) => h.termId)).size;
  const pct = expected ? Math.round((uniqueIds.length / expected) * 100) : 100;
  const other = SCENARIOS.find((s) => s.id !== activeScenario.id);
  els.summarySlot.innerHTML = `
    <div class="summary">
      <div class="summary-head">
        <h3>本场小结</h3>
        <span>${escapeHtml(activeScenario.title)}</span>
      </div>
      <div class="summary-stats">
        <div class="summary-stat"><b>${hits.length}</b><span>术语命中次数</span></div>
        <div class="summary-stat"><b>${uniqueIds.length}</b><span>个不同术语</span></div>
        <div class="summary-stat"><b>${pct}%</b><span>片段内术语覆盖（${uniqueIds.length}/${expected}）</span></div>
        <div class="summary-stat"><b>${PROMPT_LATENCY_MS} ms</b><span>平均提示延迟（模拟）</span></div>
      </div>
      <div class="summary-terms">
        ${uniqueIds.map((id) => {
          const t = GLOSSARY_BY_ID.get(id);
          return `<button class="summary-term" type="button" data-open-term="${id}" title="查看完整词条">${escapeHtml(t.en)}　${escapeHtml(t.zhMandarin)}</button>`;
        }).join('')}
      </div>
      <div class="summary-actions">
        <button class="btn btn-amber btn-sm" type="button" data-action="replay">${icons.restart}<span>重新播放本片段</span></button>
        <button class="btn btn-sm" type="button" data-action="switch-scenario">切换到「${escapeHtml(other.shortLabel)}」</button>
        <button class="btn btn-sm" type="button" data-action="download-schema" title="下载本场转写 JSON：{speaker, start_ms, end_ms, text, terms[]}（含术语上下文依据与提示延迟）">${icons.download}<span>下载本场 JSON（Who / When / What）</span></button>
      </div>
    </div>
  `;
  els.summarySlot.hidden = false;
  if (ui.autoFollow) scrollToNode(els.summarySlot, { topRatio: 0.25 });
}

/** 本场转写 Schema 下载：{speaker, start_ms, end_ms, text, terms[]}（供会后复盘 / 实验记录复用） */
function downloadSessionSchema() {
  if (!timeline) return;
  const schema = buildTranscriptSchema(activeScenario, timeline, GLOSSARY_BY_ID);
  const blob = new Blob([JSON.stringify(schema, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${activeScenario.id}-transcript-schema.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
  showToast(`已导出本场 JSON：${schema.segments.length} 句 · ${schema.segments.reduce((n, s) => n + s.terms.length, 0)} 条术语记录（含上下文依据与提示延迟）`, 'info', 3200);
}

/** 麦克风实测记录导出：供 scripts/eval-cai.mjs 计算 WER、术语召回与实测延迟 */
function buildMicSessionRecord() {
  const unique = new Set(mic.hits.map((h) => h.termId)).size;
  const dir = getMicDir(mic.lang);
  const personal = getPersonalizationState();
  const profile = getCurrentSpeakerProfile();
  return {
    schema: 'termpilot.mic-session.v1',
    engine: 'Web Speech API (browser)',
    language: dir.id,
    direction: dir.direction,
    personalization: {
      style: personal.style,
      style_label: STYLE_PRESETS[personal.style]?.label || '标准',
      custom_instruction: personal.toneNote || '',
      speaker_adaptive: Boolean(personal.speakerAdaptive),
      corpus: corpusCounts(personal.corpus),
    },
    speaker_profile: profile.samples
      ? {
          language: profile.language,
          samples: profile.samples,
          rate_per_min: profile.ratePerMin,
          rate_label: profile.rateLabel,
          expression: profile.expression,
          avg_sentence_length: profile.avgSentenceLength,
          fillers: profile.fillers,
        }
      : null,
    user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    started_at: mic.startedAtWall ? new Date(mic.startedAtWall).toISOString() : null,
    duration_ms: Math.max(0, Math.round((performance.now() - mic.startedAt) || 0)),
    first_result_ms: mic.firstResultMs,
    note: 'first_result_ms 为点击「开始聆听」到浏览器返回首个识别结果的时间，包含浏览器 ASR 与网络延迟；terms[].ui_latency_ms 仅指术语命中到卡片渲染的界面耗时。',
    finals: mic.finals.map((f, i) => ({
      index: i + 1,
      text: f.text,
      lang: f.lang || dir.id,
      translation: f.ref || '',
      base_translation: f.baseRef || '',
      translation_lang: f.refLang || '',
      translation_state: f.refState || '',
      rewrite_state: f.rewriteState || 'idle',
      style: f.refStyle || '',
      received_ms: f.ms ?? Math.round((f.time || 0) * 1000),
      confidence: f.confidence ?? null,
    })),
    terms: mic.hits.map((h) => {
      const t = GLOSSARY_BY_ID.get(h.termId);
      return {
        term_id: h.termId,
        surface: h.text,
        detected_ms: h.ms ?? Math.round((h.time || 0) * 1000),
        ui_latency_ms: h.uiLatencyMs ?? null,
        en: t?.en || '',
        zh_mandarin: t?.zhMandarin || '',
        zh_cantonese: t?.zhCantonese || '',
      };
    }),
    status: { final_count: mic.finals.length, term_count: unique, term_hits: mic.hits.length },
  };
}

function downloadMicSession() {
  const record = buildMicSessionRecord();
  const blob = new Blob([JSON.stringify(record, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `mic-session-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
  showToast(`已导出麦克风实测记录：${record.finals.length} 句 · ${record.status.term_count} 个术语；可用 npm run eval:cai 评测`, 'info', 3400);
}

/* ───────────────────────────── Spotlight / panel HTML ───────────────────────────── */

function spotlightTemplate(term, opts = {}) {
  const { label = '当前术语', etaText = '', timeText = '', pinned = false, idle = false, showUnpin = false, context = null } = opts;
  const mode = ui.promptMode;
  const compact = mode === 'compact';
  const slug = domainSlug(term.domain);
  const hasAbbr = Boolean(term.abbr);
  const len = term.en.length;
  const sizeClass = hasAbbr ? 'is-with-abbr' : len > 26 ? 'is-long' : len > 16 ? 'is-medium' : 'is-short';
  const chips = [];
  if (hasAbbr) chips.push(`<span class="spot-chip"><b>缩写</b>${escapeHtml(term.abbr)}</span>`);
  (term.variants || []).slice(0, 3).forEach((v, i) => {
    chips.push(`<span class="spot-chip">${i === 0 ? '<b>变体</b>' : ''}${escapeHtml(v)}</span>`);
  });
  const latencyText = ui.mode === 'mic'
    ? `界面响应 ${Math.round(mic.lastUiLatencyMs || 0)} ms`
    : `提示延迟 ${PROMPT_LATENCY_MS} ms`;
  const latencyTitle = ui.mode === 'mic'
    ? '术语命中 → 卡片渲染的界面耗时；语音识别本身的延迟取决于浏览器，未计入。'
    : `术语出现 → 卡片弹出：模拟管线固定 ${PROMPT_LATENCY_MS} ms（转写延迟 ${Math.round(SIM_LAG_TRANSCRIPT * 1000)} ms + 提示延迟 ${PROMPT_LATENCY_MS} ms）。`;
  return `
    <div class="spot-card mode-${mode} ${pinned ? 'is-pinned' : ''} ${idle ? 'is-idle' : ''}" data-spot-term="${term.id}" title="点击卡片定位到原文句子">
      <div class="spot-head">
        <span class="spot-dot" aria-hidden="true"></span>
        <span class="spot-label">${escapeHtml(label)}</span>
        ${etaText && etaText !== label ? `<span class="spot-eta">· ${escapeHtml(etaText)}</span>` : ''}
        <span class="spot-head-right">
          ${timeText ? `<span class="spot-time">${escapeHtml(timeText)}</span>` : ''}
          <span class="spot-latency" title="${escapeHtml(latencyTitle)}">${escapeHtml(latencyText)}</span>
          ${showUnpin ? '<button class="spot-unpin" type="button" data-action="unpin">取消固定</button>' : ''}
        </span>
      </div>
      ${hasAbbr ? `<div class="spot-abbr-row"><span class="spot-abbr-big">${escapeHtml(term.abbr)}</span><span class="spot-abbr-cap">缩写</span></div>` : ''}
      <div class="spot-en ${sizeClass}" lang="en" title="${escapeHtml(term.en)}">${escapeHtml(term.en)}</div>
      <div class="spot-block">
        <div class="spot-lang"><span class="lang-mark m" aria-hidden="true"></span>普通话</div>
        <div class="spot-zh-main">${escapeHtml(term.zhMandarin)}</div>
      </div>
      <div class="spot-block yue">
        <div class="spot-lang"><span class="lang-mark c" aria-hidden="true"></span>粤语（香港）</div>
        <div class="spot-zh-yue">${escapeHtml(term.zhCantonese)}</div>
        ${term.yueNote && !compact ? `<p class="spot-yue-note">${escapeHtml(term.yueNote)}</p>` : ''}
      </div>
      ${!compact && chips.length ? `<div class="spot-chips">${chips.join('')}</div>` : ''}
      ${!compact ? `<p class="spot-def" title="${escapeHtml(term.definition)}">${escapeHtml(term.definition)}</p>` : ''}
      ${!compact && context ? `
      <div class="spot-context ctx-${escapeHtml(context.kind)}" title="${escapeHtml(context.detail)}">
        <span class="ctx-head"><i aria-hidden="true"></i>上下文依据</span>
        <span class="ctx-kind">${escapeHtml(context.label)}</span>
        <span class="ctx-detail">${escapeHtml(context.detail)}</span>
      </div>` : ''}
      ${mode === 'detailed' ? `<div class="spot-example"><div class="ex-label">例句</div><p class="ex-en" lang="en">${escapeHtml(term.exampleEn)}</p><p class="ex-zh">${escapeHtml(term.exampleZh)}</p></div>` : ''}
      ${compact ? `
      <div class="spot-compact-actions">
        <button class="link-btn" type="button" data-locate-term="${term.id}">定位原文</button>
        <button class="link-btn" type="button" data-open-term="${term.id}">完整词条</button>
      </div>` : `
      <div class="spot-foot">
        <span class="td-domain domain-${slug}">${escapeHtml(term.domain)}</span>
        <span class="foot-kv">频次 <b>${term.freq}</b></span>
        <span class="foot-kv">难度 <b>${term.difficulty}/5</b></span>
        <span class="source" title="${escapeHtml(term.source)}">${escapeHtml(term.source)}</span>
        <span class="spot-foot-actions">
          <button class="link-btn" type="button" data-locate-term="${term.id}">定位原文</button>
          <button class="link-btn" type="button" data-open-term="${term.id}">完整词条</button>
        </span>
      </div>`}
    </div>
  `;
}

function recentStripTemplate(hits, activeId) {
  const seen = new Set();
  const items = [];
  for (let i = hits.length - 1; i >= 0 && items.length < 3; i -= 1) {
    const id = hits[i].termId;
    if (seen.has(id)) continue;
    seen.add(id);
    const term = GLOSSARY_BY_ID.get(id);
    if (term) items.push(term);
  }
  if (items.length === 0) {
    return '<span class="recent-label">最近术语</span><span class="recent-empty">等待首个术语命中…</span>';
  }
  return `<span class="recent-label">最近术语</span>${items.map((t) => `
    <button class="recent-item ${t.id === activeId ? 'is-active' : ''}" type="button" data-pin-term="${t.id}" title="固定「${escapeHtml(t.en)}」；${escapeHtml(t.zhMandarin)}">
      <span class="ri-key">${escapeHtml(t.abbr || t.en)}</span>
      <span class="ri-zh">${escapeHtml(t.zhMandarin)}</span>
    </button>`).join('')}`;
}

function aheadItemTemplate(hit, etaLabel) {
  const term = GLOSSARY_BY_ID.get(hit.termId);
  return `
    <button class="ahead-item" type="button" data-pin-term="${term.id}" title="固定「${escapeHtml(term.en)}」的提示">
      <span class="ahead-time">${escapeHtml(etaLabel)}</span>
      <span class="ahead-main">
        <span class="ahead-en" lang="en">${escapeHtml(term.abbr ? `${term.abbr} · ${term.en}` : term.en)}</span>
        <span class="ahead-zh">${escapeHtml(term.zhMandarin)}</span>
      </span>
    </button>
  `;
}

function historyItemsTemplate(hits, limit = 8) {
  return hits.slice(0, limit).map((hit) => {
    const term = GLOSSARY_BY_ID.get(hit.termId);
    return `
      <button class="history-item" type="button" data-pin-term="${term.id}" title="固定「${escapeHtml(term.en)}」的提示">
        <span class="history-time">${escapeHtml(formatTime(hit.time))}</span>
        <span class="history-en" lang="en">${escapeHtml(term.abbr ? `${term.abbr} · ${term.en}` : term.en)}</span>
        <span class="history-zh">${escapeHtml(term.zhMandarin)}</span>
      </button>
    `;
  }).join('');
}

function pinnedHitFor(termId, state) {
  if (!state) return null;
  return timeline.hits.find((h) => h.termId === termId && h.time <= state.time + 1e-9)
    || timeline.hits.find((h) => h.termId === termId)
    || null;
}

function computeLivePanel(state) {
  let spotHtml;
  let aheadHtml;
  let historyHtml;
  let historyHint;
  let spotTermId = null;

  if (ui.pinnedTermId) {
    const term = GLOSSARY_BY_ID.get(ui.pinnedTermId);
    const hit = pinnedHitFor(ui.pinnedTermId, state);
    spotTermId = term.id;
    spotHtml = spotlightTemplate(term, { label: '已固定', timeText: hit ? formatTime(hit.time) : '', pinned: true, showUnpin: true, context: hit?.context || null });
  } else if (state.currentHit) {
    const term = GLOSSARY_BY_ID.get(state.currentHit.termId);
    spotTermId = term.id;
    spotHtml = spotlightTemplate(term, {
      label: state.ended ? '最后出现' : '当前术语',
      timeText: formatTime(state.currentHit.time),
      context: state.currentHit.context || null,
    });
  } else if (state.lookahead.length > 0) {
    const hit = state.lookahead[0];
    const term = GLOSSARY_BY_ID.get(hit.termId);
    spotTermId = term.id;
    spotHtml = spotlightTemplate(term, {
      label: '即将出现',
      etaText: formatEta(hit.eta),
      timeText: formatTime(hit.time),
      idle: true,
      context: hit.context || null,
    });
  } else {
    spotHtml = '<div class="spot-card is-idle"><div class="panel-empty">播放开始后，命中的术语会显示在这里。</div></div>';
  }

  let aheadItems = state.lookahead;
  if (!ui.pinnedTermId && !state.currentHit && aheadItems.length > 0) {
    aheadItems = aheadItems.slice(1);
  }
  aheadItems = aheadItems.slice(0, 2);
  if (aheadItems.length > 0) {
    aheadHtml = aheadItems.map((h) => aheadItemTemplate(h, formatEta(h.eta))).join('');
  } else if (state.ended) {
    aheadHtml = '<div class="panel-empty">已到本场末尾，没有更多前瞻术语。</div>';
  } else {
    aheadHtml = '<div class="panel-empty">暂无更多前瞻术语。</div>';
  }

  const reversed = [...state.hits].reverse();
  const uniqueCount = new Set(state.hits.map((h) => h.termId)).size;
  historyHint = state.hits.length ? `${uniqueCount} 个术语 · ${state.hits.length} 次` : '';
  historyHtml = reversed.length
    ? historyItemsTemplate(reversed, panelHistoryLimit)
    : '<div class="panel-empty">术语命中后会在这里留痕，点击任意一条可固定到上方。</div>';
  const recentActiveId = ui.pinnedTermId || (state.currentHit && state.currentHit.termId) || spotTermId;
  const recentHtml = recentStripTemplate(state.hits, recentActiveId);

  return { spotHtml, recentHtml, aheadHtml, historyHtml, historyHint };
}

function computeMicPanel() {
  let spotHtml;
  const pinned = ui.pinnedTermId;
  const activeId = pinned || mic.currentTermId;
  if (activeId) {
    const term = GLOSSARY_BY_ID.get(activeId);
    const lastHit = [...mic.hits].reverse().find((h) => h.termId === activeId);
    spotHtml = spotlightTemplate(term, {
      label: pinned ? '已固定' : '当前术语',
      timeText: lastHit ? formatTime(lastHit.time) : '',
      pinned: Boolean(pinned),
      showUnpin: Boolean(pinned),
    });
  } else {
    spotHtml = '<div class="spot-card is-idle"><div class="panel-empty">请说英语。识别到术语库中的词时，这里会立即显示普通话与粤语（香港）译名。</div></div>';
  }
  const aheadHtml = '<div class="panel-empty">实时识别模式下不提供前瞻提示。</div>';
  const reversed = [...mic.hits].reverse();
  const uniqueCount = new Set(mic.hits.map((h) => h.termId)).size;
  const historyHint = mic.hits.length ? `${uniqueCount} 个术语 · ${mic.hits.length} 次` : '';
  const historyHtml = reversed.length
    ? historyItemsTemplate(reversed, panelHistoryLimit)
    : '<div class="panel-empty">说出的术语会在这里留痕。</div>';
  const recentHtml = recentStripTemplate(mic.hits, activeId);
  return { spotHtml, recentHtml, aheadHtml, historyHtml, historyHint };
}

function renderLivePanel(state) {
  const data = ui.mode === 'mic' ? computeMicPanel() : computeLivePanel(state || currentPromptState());
  if (data.spotHtml !== panelCache.spot) {
    els.spotSlot.innerHTML = data.spotHtml;
    panelCache.spot = data.spotHtml;
  }
  if (data.recentHtml !== panelCache.recent) {
    els.recentStrip.innerHTML = data.recentHtml;
    panelCache.recent = data.recentHtml;
  }
  if (data.aheadHtml !== panelCache.ahead) {
    els.aheadList.innerHTML = data.aheadHtml;
    panelCache.ahead = data.aheadHtml;
  }
  if (data.historyHtml !== panelCache.history || data.historyHint !== panelCache.hint) {
    els.historyList.innerHTML = data.historyHtml;
    els.historyHint.textContent = data.historyHint;
    panelCache.history = data.historyHtml;
    panelCache.hint = data.historyHint;
  }
  els.aheadSection.hidden = ui.promptMode === 'compact';
}

/* ───────────────────────────── Right glossary tab ───────────────────────────── */

function filteredPanelTerms() {
  const q = ui.rightQuery.trim().toLowerCase();
  return GLOSSARY.filter((t) => {
    if (ui.rightDomain !== 'all' && t.domain !== ui.rightDomain) return false;
    if (ui.rightClipOnly && !t.inExcerpt) return false;
    if (!q) return true;
    const hay = [t.en, t.abbr, ...(t.variants || []), t.zhMandarin, t.zhCantonese, t.definition, t.domain]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}

function renderRightGlossary() {
  if (!els.panelTermList) return;
  const list = filteredPanelTerms();
  const excerptCount = GLOSSARY.filter((t) => t.inExcerpt).length;
  const candidateCount = GLOSSARY.filter((t) => t.candidate).length;
  els.panelCount.textContent = `共 ${list.length} 条 · 全部 ${GLOSSARY.length} 条：${excerptCount} 条出现在演示音频，${candidateCount} 条为候选扩展词`;
  if (list.length === 0) {
    els.panelTermList.innerHTML = '<div class="panel-empty">没有找到匹配的术语。可以换一个中英文关键词，或清除领域与「仅演示音频」筛选。</div>';
    return;
  }
  els.panelTermList.innerHTML = list.map((t) => `
    <button class="panel-term domain-${domainSlug(t.domain)}" type="button" data-glossary-term="${t.id}">
      <span class="pt-top">
        <span class="pt-en" lang="en">${escapeHtml(t.en)}</span>
        ${t.abbr ? `<span class="pt-abbr">${escapeHtml(t.abbr)}</span>` : ''}
        <span class="pt-domain">${escapeHtml(t.domain)}</span>
      </span>
      <span class="pt-zh">${escapeHtml(t.zhMandarin)}</span>
      <span class="pt-yue">${escapeHtml(t.zhCantonese)}</span>
    </button>
  `).join('');
}

function setRightTab(tab) {
  ui.rightTab = tab;
  $$('.panel-tab', root).forEach((btn) => btn.setAttribute('aria-selected', String(btn.dataset.panel === tab)));
  els.panelLive.hidden = tab !== 'live';
  els.panelGlossary.hidden = tab !== 'glossary';
  els.panelBody.scrollTop = 0;
  if (tab === 'glossary') renderRightGlossary();
  else renderLivePanel(currentPromptState());
}

function pinTerm(termId) {
  if (!GLOSSARY_BY_ID.has(termId)) return;
  ui.pinnedTermId = termId;
  if (ui.rightTab !== 'live') setRightTab('live');
  panelCache.spot = '';
  panelCache.recent = '';
  renderLivePanel(currentPromptState());
  els.panelBody.scrollTop = 0;
}

function unpinTerm() {
  ui.pinnedTermId = null;
  panelCache.spot = '';
  panelCache.recent = '';
  renderLivePanel(currentPromptState());
}

/** 右侧卡片 → 左侧原文：滚动到对应句子并高亮；尚未转写到则提示预计出现时间 */
function locateTermInTranscript(termId) {
  if (!timeline || !lastState) return;
  const term = GLOSSARY_BY_ID.get(termId);
  if (!term) return;
  const hits = timeline.hits.filter((h) => h.termId === termId);
  if (hits.length === 0) {
    showToast(`「${term.en}」不在当前场景语料中${term.candidate ? '（候选扩展词条）' : ''}。`, 'info', 2800);
    return;
  }
  const pState = currentPromptState();
  const now = pState?.time ?? 0;
  const hit = [...hits].reverse().find((h) => h.time <= now + 1e-9) || hits[0];
  const visible = hit.sentenceIndex < lastState.completedCount || hit.sentenceIndex === lastState.activeIndex;
  if (!visible) {
    showToast(`「${term.abbr || term.en}」将在约 ${formatTime(hit.time)} 出现在原文中（当前尚未转写到该句）。`, 'info', 3000);
    return;
  }
  const node = sentenceNodes[hit.sentenceIndex]?.wrap;
  if (!node) return;
  scrollToNode(node, { force: true, topRatio: 0.35 });
  node.classList.add('is-linked');
  $$('.term-token', node).forEach((tok) => {
    if (tok.dataset.term === termId) tok.classList.add('is-linked-flash');
  });
  if (linkedTimer) clearTimeout(linkedTimer);
  linkedTimer = setTimeout(() => {
    node.classList.remove('is-linked');
    $$('.term-token.is-linked-flash', node).forEach((tok) => tok.classList.remove('is-linked-flash'));
  }, 2300);
}

/* ───────────────────────────── Scrolling ───────────────────────────── */

function scrollToNode(node, { topRatio = 0.4, force = false } = {}) {
  if (!node || !els.transcriptScroll) return;
  if (!force && !ui.autoFollow) return;
  const container = els.transcriptScroll;
  const cRect = container.getBoundingClientRect();
  const nRect = node.getBoundingClientRect();
  const desired = container.scrollTop + (nRect.top - cRect.top) - Math.max(8, container.clientHeight * topRatio);
  const max = Math.max(0, container.scrollHeight - container.clientHeight);
  const top = Math.min(Math.max(desired, 0), max);
  ignoreScrollUntil = performance.now() + 820;
  container.scrollTo({ top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

function scrollToRelevant(state, force = false) {
  if (state.activeIndex !== null && sentenceNodes[state.activeIndex]) {
    scrollToNode(sentenceNodes[state.activeIndex].wrap, { force });
  } else if (state.completedCount > 0 && sentenceNodes[state.completedCount - 1]) {
    scrollToNode(sentenceNodes[state.completedCount - 1].wrap, { force });
  }
}

function onTranscriptScroll() {
  if (performance.now() < ignoreScrollUntil) return;
  const c = els.transcriptScroll;
  const distance = c.scrollHeight - c.scrollTop - c.clientHeight;
  if (distance > 110) {
    ui.autoFollow = false;
    els.goLiveBtn.hidden = false;
  } else if (distance < 36) {
    ui.autoFollow = true;
    els.goLiveBtn.hidden = true;
  }
}

function goLive() {
  ui.autoFollow = true;
  els.goLiveBtn.hidden = true;
  if (lastState?.ended) scrollToNode(els.summarySlot, { force: true, topRatio: 0.16 });
  else scrollToRelevant(lastState, true);
}

/* ───────────────────────────── Simulation rendering ───────────────────────────── */

function renderAt(time) {
  if (!timeline) return;
  const raw = Math.min(Math.max(Number(time) || 0, 0), timeline.duration);
  const ended = raw >= timeline.duration - 0.04;
  let tw;
  let tp;
  if (ended || !ui.playing || ui.mode !== 'sim') {
    tw = ended ? timeline.duration : raw;
    tp = tw;
  } else {
    // 播放中：转写滞后 1.2s，提示再滞后 0.3s；暂停后继续时从已显示的 floor 平滑追赶，不回退
    const floor = Math.min(ui.transcriptFloor || 0, raw);
    tw = Math.min(raw, Math.max(raw - SIM_LAG_TRANSCRIPT, floor));
    tp = Math.min(raw, Math.max(raw - SIM_LAG_TRANSCRIPT - SIM_LAG_PROMPT, floor));
  }
  const state = stateAt(timeline, tw, { lookahead: 3 });
  const promptState = Math.abs(tp - tw) < 1e-6 ? state : stateAt(timeline, tp, { lookahead: 3 });
  lastState = state;
  lastPromptState = promptState;
  ui.transcriptRawTime = raw;

  if (ui.mode === 'sim') {
    els.micLines.hidden = true;
    updateEmptyVisibility(state, raw, ended);
    updateSentences(state);
    updateSummary(state);
    renderTransport(state, raw, promptState);
    renderLivePanel(promptState);
    updateStagePlayBtn(raw, ended);
    if (ui.autoFollow) {
      if (ended) {
        // updateSummary 会在小结首次出现时滚动到小结
      } else if (state.activeIndex !== null && state.activeIndex !== lastActiveIndex) {
        scrollToNode(sentenceNodes[state.activeIndex].wrap);
      }
    }
    lastActiveIndex = state.activeIndex;
  } else {
    updateStagePlayBtn(raw, false);
  }
  updateStatus();
}

function handleTick(time) {
  if (ui.mode !== 'sim') return;
  renderAt(time);
}

function handlePlayState(playing, reason = '') {
  ui.playing = Boolean(playing);
  if (!ui.playing) {
    ui.transcriptFloor = reason === 'idle' ? 0 : Math.min(playback.getTime(), timeline?.duration || 0);
  }
  if (reason === 'idle') {
    ui.transcriptFloor = 0;
    lastActiveIndex = null;
    ui.stagePlayKey = '';
  }
  updateTransportControls();
  updateStagePlayBtn(ui.transcriptRawTime || 0, Boolean(lastState?.ended));
  updateStatus();
}

function handlePlaybackError() {
  showToast('音频播放失败。请刷新页面重试，或检查 assets/audio 下的本地音频文件是否存在。', 'warn', 5200);
}

function handleEnded() {
  ui.autoFollow = true;
  els.goLiveBtn.hidden = true;
}

function seekTo(target) {
  if (ui.mode === 'mic') return;
  const clamped = Math.min(Math.max(Number(target) || 0, 0), timeline.duration);
  ui.autoFollow = true;
  ui.transcriptFloor = clamped;
  els.goLiveBtn.hidden = true;
  lastActiveIndex = null;
  playback.seek(clamped);
  renderAt(playback.getTime());
  if (lastState) {
    if (lastState.ended) scrollToNode(els.summarySlot, { force: true, topRatio: 0.2 });
    else scrollToRelevant(lastState, true);
  }
}

function setSpeed(rate) {
  if (!RATES.includes(rate)) return;
  ui.speed = rate;
  playback.setRate(rate);
  updateTransportControls();
}

function toggleZh() {
  ui.showZh = !ui.showZh;
  els.zhToggle.checked = ui.showZh;
  if (ui.mode === 'sim' && lastState) renderAt(playback.getTime());
}

/* ───────────────────────────── Scenario loading ───────────────────────────── */

function renderSessionLine() {
  const sc = activeScenario;
  const isHk = sc.region === 'hk';
  const ext = `<span class="ext-ico" aria-hidden="true">${icons.external}</span>`;
  let sourceHtml = '';
  if (isHk) {
    const title = sc.titleEn || sc.title;
    const date = sc.publishedDate || '';
    sourceHtml = `
      <span class="session-source-label">来源</span>
      <a class="source-link" href="${escapeHtml(sc.sourceUrl)}" target="_blank" rel="noopener noreferrer" title="打开政府新闻处新闻稿">政府新闻处新闻稿《${escapeHtml(title)}》${date ? `（info.gov.hk，${escapeHtml(date)}）` : ''}${ext}</a>
      ${sc.videoUrl ? `<span class="sep">·</span><a class="source-link" href="${escapeHtml(sc.videoUrl)}" target="_blank" rel="noopener noreferrer" title="打开 ISD webcast 视频页">${escapeHtml(sc.videoLabel || 'ISD webcast 视频')}${ext}</a>` : ''}
      <span class="sep">·</span><span>官方英文原声 · 仅作非商业演示</span>
    `;
  } else if (sc.sourceUrl) {
    sourceHtml = `
      <span class="session-source-label">来源</span>
      <a class="source-link" href="${escapeHtml(sc.sourceUrl)}" target="_blank" rel="noopener noreferrer" title="打开 TED 原页面">${escapeHtml(sc.titleEn || sc.title)}（TED 2023）${ext}</a>
      <span class="sep">·</span><span>仅演示用途（非商业）</span>
    `;
  }
  els.sessionLine.innerHTML = `
    <div class="session-main">
      <span class="chip ${isHk ? 'chip-coral' : 'chip-amber'}"><i></i>${escapeHtml(sc.notice)}</span>
      <span class="session-title">${escapeHtml(sc.title)}</span>
      <span class="sep">/</span>
      <span class="session-speaker">${escapeHtml(sc.speaker)}</span>
      <span class="sep">/</span>
      <span>${escapeHtml(formatDuration(sc.duration))}</span>
      <span class="sep">/</span>
      <span>${escapeHtml(sc.accent)}</span>
    </div>
    ${sourceHtml ? `<div class="session-source">${sourceHtml}</div>` : ''}
  `;
  els.sessionLine.title = `${sc.modeNote} ${sc.license}`;
}

function resetPanelCaches() {
  panelCache = { spot: '', recent: '', ahead: '', history: '', hint: '__init__' };
}

function selectScenario(scenarioId, { autoplay = false } = {}) {
  const sc = SCENARIOS.find((s) => s.id === scenarioId);
  if (!sc) return;
  if (ui.mode === 'mic') exitMicMode({ silent: true });
  activeScenario = sc;
  timeline = TIMELINES.get(sc.id);
  ui.pinnedTermId = null;
  ui.autoFollow = true;
  ui.scrubbing = false;
  ui.speed = 1;
  ui.transcriptFloor = 0;
  ui.transcriptRawTime = 0;
  ui.stagePlayKey = '';
  lastActiveIndex = null;
  summaryKey = '';
  lastState = null;
  lastPromptState = null;
  if (linkedTimer) clearTimeout(linkedTimer);
  resetPanelCaches();

  $$('.scenario-tab', root).forEach((tab) => {
    tab.setAttribute('aria-selected', String(tab.dataset.scenario === sc.id));
  });
  renderSessionLine();
  const rawLink = $('#rawAudioLink', root);
  if (rawLink) {
    rawLink.hidden = !sc.audio;
    if (sc.audio) rawLink.href = sc.audio;
  }
  const volumeGroup = $('.volume-group', els.transport);
  if (volumeGroup) volumeGroup.hidden = !sc.audio;
  buildSentenceShells();
  buildMarkers();
  renderEmptyState();
  els.summarySlot.hidden = true;
  els.summarySlot.innerHTML = '';
  els.micLines.hidden = true;
  els.micLines.innerHTML = '';
  els.goLiveBtn.hidden = true;
  els.transcriptScroll.scrollTop = 0;
  els.timeTotal.textContent = formatTime(sc.duration);
  els.progressRange.max = String(sc.duration);
  els.progressRange.value = '0';

  playback.load({ audioSrc: sc.audio, duration: sc.duration });
  updateTransportControls();
  renderAt(0);
  if (ui.rightTab === 'glossary') renderRightGlossary();
  if (autoplay) playback.play();
}

/* ───────────────────────────── Microphone mode ───────────────────────────── */

function micElapsed() {
  return Math.max(0, (performance.now() - mic.startedAt) / 1000);
}

function getCurrentSpeakerProfile() {
  return analyzeSpeaker(mic.speakerSamples, mic.speakerLang || getMicDir(mic.lang).source);
}

function personalizationDirection(entry) {
  const dir = getMicDir(entry?.lang || mic.lang);
  const isZhEn = dir.direction === 'zh-en';
  return {
    dir,
    isZhEn,
    from: isZhEn ? 'zh-CN' : 'en',
    target: isZhEn ? 'en' : (getLocale() === 'zh-Hant' ? 'zh-TW' : 'zh-CN'),
  };
}

function updateMicTerms(text, isFinal) {
  const matches = matcher.find(text);
  const added = [];
  for (const m of matches) {
    if (mic.utteranceTermIds.has(m.termId)) continue;
    mic.utteranceTermIds.add(m.termId);
    const ms = Math.round(micElapsed() * 1000);
    const hit = { termId: m.termId, time: ms / 1000, ms, text: m.text, uiLatencyMs: null };
    mic.hits.push(hit);
    added.push(hit);
    mic.currentTermId = m.termId;
  }
  if (isFinal) mic.utteranceTermIds = new Set();
  return added;
}

function renderMicLines() {
  if (ui.mode !== 'mic') return;
  const dir = getMicDir(mic.lang);
  const isZhEn = dir.direction === 'zh-en';
  const srcLang = isZhEn ? 'zh-CN' : 'en';
  const waiting = mic.finals.length === 0 && !mic.interim;
  let html = '';
  if (waiting) {
    const isStarting = mic.state === 'starting';
    html = `
      <div class="mic-wait">
        <span class="empty-eyebrow"><i></i>${isStarting ? '正在启动麦克风' : '正在聆听'}</span>
        <h2>${isStarting ? '请允许使用麦克风…' : (isZhEn ? '请开始说中文。' : '请开始说英语。')}</h2>
        <p class="empty-lead">${isZhEn
          ? '识别结果会先以临时字幕出现，确认后落为一句，并自动附上英文参考译文；术语库中的词会按英文译文在右栏给出译名提示。'
          : '识别结果会先以临时字幕出现，确认后落为一句，并自动附上中文参考译文。术语库中的词会立即在右栏给出译名提示。'}</p>
      </div>
    `;
  } else {
    const finalsHtml = mic.finals.map((f, idx) => `
      <div class="mic-final">
        <span class="mic-final-time">${formatTime(f.time)}</span>
        <p class="mic-final-text" lang="${f.lang === 'zh-CN' ? 'zh-CN' : 'en'}"></p>
        ${micRefHtml(f, idx)}
      </div>
    `).join('');
    const hint = isZhEn
      ? '<p class="mic-hint">还没有命中术语库中的词。英文译文出现术语库中的词时，这里会给出译名提示。</p>'
      : '<p class="mic-hint">还没有命中术语库中的词。试试说 “generative AI”、“guardrail” 或 “personal tutor”。</p>';
    html = `
      <div class="mic-finals">${finalsHtml}</div>
      ${mic.interim ? `
        <div class="mic-live-card">
          <div class="mic-live-label"><span class="mic-bars" aria-hidden="true"><i></i><i></i><i></i></span>正在识别</div>
          <p class="mic-interim" lang="${srcLang}"></p>
        </div>` : ''}
      ${mic.hits.length === 0 ? hint : ''}
    `;
  }
  const micStateLabel = mic.state === 'starting' ? '正在启动' : mic.state === 'error' ? '识别中断' : '聆听中';
  const micUniqueTerms = new Set(mic.hits.map((h) => h.termId)).size;
  html += `
    <div class="mic-status" id="micStatus" role="status">
      <span>识别状态：${micStateLabel} · 已识别术语：${micUniqueTerms} 个（${mic.hits.length} 次）</span>
      <button class="link-btn mic-export-btn" type="button" data-action="download-mic-schema" title="导出本场麦克风转写 JSON，供 scripts/eval-cai.mjs 计算 WER、术语召回与实测延迟">${icons.download}<span>导出本场 JSON</span></button>
    </div>`;
  els.micLines.innerHTML = html;
  // 用 DOM 写入英文并用同一 matcher 高亮术语
  const finalPs = $$('.mic-final-text', els.micLines);
  mic.finals.forEach((f, idx) => {
    if (finalPs[idx]) appendRich(finalPs[idx], f.text);
  });
  const interimP = $('.mic-interim', els.micLines);
  if (interimP) appendRich(interimP, mic.interim);
  els.micLines.hidden = false;
  els.sentences.hidden = true;
  els.transcriptEmpty.hidden = true;
  els.summarySlot.hidden = true;
  els.streamWaiting.hidden = true;
  els.transcriptInner.classList.remove('is-empty');
  ignoreScrollUntil = performance.now() + 400;
  els.transcriptScroll.scrollTop = els.transcriptScroll.scrollHeight;
}

function markMicResultLatency(added, t0) {
  if (mic.firstResultMs == null) mic.firstResultMs = Math.max(0, Math.round(performance.now() - mic.startedAt));
  if (added.length) {
    const uiMs = Math.max(0, Math.round(performance.now() - t0));
    for (const h of added) h.uiLatencyMs = uiMs;
  }
}

/** 麦克风最终句子的参考译文区（英文 → 中文或中文 → 英文自动翻译，带 loading / 失败重试与个性化状态） */
function micRefHtml(entry, idx) {
  const tag = entry.lang === 'zh-CN' ? '英文' : '参考';
  if (entry.refState === 'done' && entry.ref) {
    let extra = '';
    if (entry.rewriteState === 'pending') {
      extra = '<span class="mic-style-status">正在个性化润色…</span>';
    } else if (entry.rewriteState === 'done' && entry.refStyle) {
      const label = STYLE_PRESETS[entry.refStyle]?.label || '标准';
      extra = `<span class="mic-style-tag">${escapeHtml(label)}</span>`;
    } else if (entry.rewriteState === 'error') {
      extra = `<span class="mic-style-status is-error">个性化暂不可用</span><button class="link-btn mic-style-retry" type="button" data-action="retry-mic-rewrite" data-index="${idx}">重试</button>`;
    } else if (entry.rewriteState === 'unconfigured' && entry.refStyle) {
      extra = '<span class="mic-style-status">未配置模型 · 显示基础译文</span>';
    }
    return `<p class="mic-final-zh"><span class="zh-tag">${tag}</span><span class="mic-zh-text" lang="${entry.refLang || 'zh-CN'}">${escapeHtml(entry.ref)}</span>${extra}</p>`;
  }
  if (entry.refState === 'error') {
    return `<p class="mic-final-zh is-error"><span class="zh-tag">${tag}</span><span class="mic-zh-status">翻译暂不可用</span><button class="link-btn mic-zh-retry" type="button" data-action="retry-mic-translation" data-index="${idx}">重试</button></p>`;
  }
  return `<p class="mic-final-zh is-pending"><span class="zh-tag">${tag}</span><span class="mic-zh-status">正在翻译…</span></p>`;
}

function buildRewritePayload(entry) {
  const { dir, isZhEn, from, target } = personalizationDirection(entry);
  const personal = getPersonalizationState();
  const speaker = entry.speakerProfile || getCurrentSpeakerProfile();
  const payload = buildPersonalizationPayload({
    personal,
    corpus: personal.corpus,
    text: entry.text,
    baseTranslation: entry.baseRef || entry.ref || '',
    sourceLang: from,
    targetLang: target,
    speaker,
  });
  return { dir, isZhEn, target, payload, personal };
}

/** 按当前风格 / 个人语料 / 说话者画像调用大模型改写；未配置或失败时保留基础译文。 */
async function rewriteMicFinal(entry) {
  if (!entry || !mic.finals.includes(entry)) return;
  const { isZhEn, payload, personal } = buildRewritePayload(entry);
  if (!payload.shouldRewrite) {
    entry.rewriteState = 'idle';
    entry.refStyle = '';
    if (ui.mode === 'mic') renderMicLines();
    return;
  }
  entry.refStyle = personal.style;
  if (!getLlmStatus().configured) {
    const explicitActive = isPersonalizationActive(personal, personal.corpus);
    if (explicitActive) {
      entry.rewriteState = 'unconfigured';
      if (ui.mode === 'mic') renderMicLines();
    } else {
      entry.rewriteState = 'idle';
      entry.refStyle = '';
    }
    return;
  }
  entry.rewriteState = 'pending';
  entry.rewriteError = '';
  if (ui.mode === 'mic') renderMicLines();
  try {
    const res = await fetch('/api/rewrite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 503 || data.error === 'LLM_NOT_CONFIGURED') {
      if (!mic.finals.includes(entry)) return;
      entry.rewriteState = 'unconfigured';
    } else {
      if (!res.ok || !data.ok || typeof data.translation !== 'string' || !data.translation.trim()) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      if (!mic.finals.includes(entry)) return;
      entry.ref = data.translation.trim();
      entry.refProvider = data.provider || 'llm';
      entry.refStyle = personal.style;
      entry.rewriteState = 'done';
      if (isZhEn) {
        const t0 = performance.now();
        const added = updateMicTerms(entry.ref, true);
        if (added.length) {
          const uiMs = Math.max(0, Math.round(performance.now() - t0));
          for (const h of added) h.uiLatencyMs = uiMs;
          mic.lastUiLatencyMs = uiMs;
        }
      }
    }
  } catch (err) {
    if (!mic.finals.includes(entry)) return;
    entry.rewriteState = 'error';
    entry.rewriteError = String(err?.message || err);
  }
  if (ui.mode === 'mic') {
    renderMicLines();
    if (isZhEn) renderLivePanel(currentPromptState());
  }
}

/** 自动翻译一句最终转写；成功后把参考译文附在原句下方。中文→英文时再按英文译文匹配术语，并按需进行个性化改写。 */
async function translateMicFinal(entry) {
  if (!entry || !mic.finals.includes(entry)) return;
  const { isZhEn, from, target } = personalizationDirection(entry);
  entry.refState = 'pending';
  entry.refError = '';
  if (ui.mode === 'mic') renderMicLines();
  try {
    const res = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: entry.text, from, to: target }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok || typeof data.translation !== 'string' || !data.translation.trim()) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    if (!mic.finals.includes(entry)) return;
    entry.ref = data.translation.trim();
    entry.baseRef = entry.ref;
    entry.refLang = target;
    entry.refProvider = data.provider || '';
    entry.refState = 'done';
    entry.rewriteState = 'idle';
    entry.refStyle = '';
    if (isZhEn) {
      const t0 = performance.now();
      const added = updateMicTerms(entry.ref, true);
      if (added.length) {
        const uiMs = Math.max(0, Math.round(performance.now() - t0));
        for (const h of added) h.uiLatencyMs = uiMs;
        mic.lastUiLatencyMs = uiMs;
      }
    }
  } catch (err) {
    if (!mic.finals.includes(entry)) return;
    entry.refState = 'error';
    entry.refError = String(err?.message || err);
  }
  if (ui.mode === 'mic') {
    renderMicLines();
    if (isZhEn) renderLivePanel(currentPromptState());
  }
  if (entry.refState === 'done') rewriteMicFinal(entry);
}

function handleMicInterim(text) {
  if (ui.mode !== 'mic') return;
  if (!mic.utteranceStartedAt) mic.utteranceStartedAt = performance.now();
  const t0 = performance.now();
  mic.interim = text;
  const added = updateMicTerms(text, false);
  renderMicLines();
  renderLivePanel(currentPromptState());
  markMicResultLatency(added, t0);
  if (added.length) mic.lastUiLatencyMs = Math.max(0, Math.round(performance.now() - t0));
}

function handleMicFinal(text, meta) {
  if (ui.mode !== 'mic') return;
  const t0 = performance.now();
  const now = performance.now();
  const started = mic.utteranceStartedAt || mic.lastFinalAt || mic.startedAt;
  const durationMs = Math.max(500, Math.min(30000, now - started));
  mic.utteranceStartedAt = null;
  mic.lastFinalAt = now;
  mic.speakerSamples.push({ text, durationMs });
  const speakerProfile = getCurrentSpeakerProfile();
  const added = updateMicTerms(text, true);
  const ms = Math.round(micElapsed() * 1000);
  const entry = {
    text,
    lang: mic.lang,
    time: ms / 1000,
    ms,
    confidence: meta?.confidence ?? null,
    ref: null,
    baseRef: null,
    refState: 'pending',
    refLang: null,
    refProvider: '',
    rewriteState: 'idle',
    refStyle: '',
    rewriteError: '',
    speakerProfile,
  };
  mic.finals.push(entry);
  mic.interim = '';
  renderMicLines();
  renderLivePanel(currentPromptState());
  refreshPersonalizeLive();
  markMicResultLatency(added, t0);
  if (added.length) mic.lastUiLatencyMs = Math.max(0, Math.round(performance.now() - t0));
  translateMicFinal(entry);
}

function handleMicState(state) {
  if (ui.mode !== 'mic') return;
  mic.state = state;
  if (state !== 'stopped') renderMicLines();
  updateStatus();
}

function handleMicError(info) {
  if (info.code === 'unsupported') {
    showToast(info.message, 'warn', 5200);
    return;
  }
  showToast(info.message, info.fatal ? 'warn' : 'info', info.fatal ? 5200 : 2400);
  if (info.fatal && ui.mode === 'mic') {
    exitMicMode({ silent: true });
  }
}

function enterMicMode() {
  const support = getSpeechSupport();
  if (!support.supported) {
    showToast('当前浏览器不支持 Web Speech API 实时语音识别（建议使用 Chrome 或 Edge）。模拟演示不受影响，已保持在模拟模式。', 'warn', 5600);
    return;
  }
  if (playback && ui.playing) playback.pause();
  ui.mode = 'mic';
  ui.pinnedTermId = null;
  mic.lang = els.micLang && MIC_LANGS[els.micLang.value] ? els.micLang.value : selectedMicLang;
  mic.state = 'starting';
  mic.interim = '';
  mic.finals = [];
  mic.hits = [];
  mic.currentTermId = null;
  mic.utteranceTermIds = new Set();
  mic.startedAt = performance.now();
  mic.startedAtWall = Date.now();
  mic.firstResultMs = null;
  mic.lastUiLatencyMs = 0;
  mic.speakerSamples = [];
  mic.utteranceStartedAt = null;
  mic.lastFinalAt = mic.startedAt;
  summaryKey = '';
  resetPanelCaches();
  const dir = getMicDir(mic.lang);
  mic.speakerLang = dir.source;
  els.micBanner.innerHTML = dir.direction === 'zh-en'
    ? '<b>实时麦克风已开启</b>　请说中文（普通话）。每句确认后会自动给出英文参考译文；Chrome / Edge 会把音频发送到其语音识别服务，句子文本会经本机服务器发送到在线翻译服务。请勿在涉密或未获同意的会议中使用。'
    : '<b>实时麦克风已开启</b>　请说英语。每句确认后会自动给出中文参考译文；Chrome / Edge 会把音频发送到其语音识别服务，句子文本会经本机服务器发送到在线翻译服务。请勿在涉密或未获同意的会议中使用。';
  els.micBanner.hidden = false;
  els.goLiveBtn.hidden = true;
  updateTransportControls();
  renderMicLines();
  updateStatus();
  renderLivePanel(currentPromptState());

  mic.engine = createSpeechEngine({
    lang: dir.id,
    onInterim: handleMicInterim,
    onFinal: handleMicFinal,
    onState: handleMicState,
    onError: handleMicError,
  });
  const ok = mic.engine.start();
  if (!ok) {
    exitMicMode({ silent: true });
  }
}

function exitMicMode({ silent = false } = {}) {
  if (mic.engine) {
    mic.engine.stop();
    mic.engine = null;
  }
  const wasMic = ui.mode === 'mic';
  ui.mode = 'sim';
  mic.state = 'idle';
  mic.interim = '';
  mic.finals = [];
  mic.hits = [];
  mic.currentTermId = null;
  ui.pinnedTermId = null;
  if (!wasMic) return;
  els.micBanner.hidden = true;
  els.micLines.hidden = true;
  els.micLines.innerHTML = '';
  sentenceSigs = sentenceSigs.map(() => '');
  resetPanelCaches();
  lastActiveIndex = null;
  lastPromptState = null;
  ui.transcriptFloor = playback.getTime();
  updateTransportControls();
  lastState = stateAt(timeline, playback.getTime());
  lastPromptState = lastState;
  renderAt(playback.getTime());
  if (!silent) showToast('已停止实时麦克风，回到模拟演示。', 'info', 2600);
}

function stopMic() {
  exitMicMode();
}

/* ───────────────────────────── Events ───────────────────────────── */

function bindControls() {
  els.zhToggle.addEventListener('change', () => {
    ui.showZh = els.zhToggle.checked;
    if (ui.mode === 'sim' && lastState) renderAt(playback.getTime());
  });

  if (els.micLang) {
    els.micLang.addEventListener('change', () => {
      const next = MIC_LANGS[els.micLang.value] ? els.micLang.value : 'en-US';
      selectedMicLang = next;
      saveSelectedMicLang(next);
      updateStageLang();
    });
  }

  els.micBtn.addEventListener('click', () => {
    if (ui.mode === 'mic') stopMic();
    else enterMicMode();
  });

  if (els.personalizeBtn) {
    els.personalizeBtn.addEventListener('click', () => openPersonalize());
  }

  els.playBtn.addEventListener('click', () => {
    if (ui.mode === 'mic') return;
    playback.toggle();
  });

  els.restartBtn.addEventListener('click', () => {
    if (ui.mode === 'mic') return;
    ui.autoFollow = true;
    ui.transcriptFloor = 0;
    lastActiveIndex = null;
    lastPromptState = null;
    playback.restart();
  });

  els.backBtn.addEventListener('click', () => {
    if (ui.mode === 'mic') return;
    const anchor = lastState?.ended ? timeline.duration : playback.getTime();
    seekTo(anchor - 5);
  });

  els.forwardBtn.addEventListener('click', () => {
    if (ui.mode === 'mic') return;
    const anchor = lastState?.ended ? timeline.duration : playback.getTime();
    seekTo(anchor + 5);
  });

  const stopScrub = () => { ui.scrubbing = false; };
  els.progressRange.addEventListener('pointerdown', () => { ui.scrubbing = true; });
  els.progressRange.addEventListener('keydown', () => { ui.scrubbing = true; });
  els.progressRange.addEventListener('input', () => {
    if (ui.mode === 'mic') return;
    const value = Number(els.progressRange.value);
    ui.autoFollow = true;
    ui.transcriptFloor = value;
    els.goLiveBtn.hidden = true;
    lastActiveIndex = null;
    playback.seek(value);
    els.progressRange.style.setProperty('--fill', `${(value / timeline.duration) * 100}%`);
    els.timeNow.textContent = formatTime(value);
    renderAt(value);
  });
  els.progressRange.addEventListener('change', () => {
    stopScrub();
    if (ui.mode === 'sim' && lastState) {
      if (lastState.ended) scrollToNode(els.summarySlot, { force: true, topRatio: 0.2 });
      else scrollToRelevant(lastState, true);
    }
  });
  els.progressRange.addEventListener('pointerup', stopScrub);
  els.progressRange.addEventListener('pointercancel', stopScrub);
  els.progressRange.addEventListener('blur', stopScrub);

  els.transport.addEventListener('click', (event) => {
    const speedBtn = event.target.closest('.speed-btn');
    if (speedBtn) setSpeed(Number(speedBtn.dataset.rate));
  });
  els.muteBtn.addEventListener('click', toggleMute);
  els.volumeRange.addEventListener('input', () => setVolumeValue(els.volumeRange.value));

  els.shortcutBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleShortcuts();
  });
  els.shortcutsPop.addEventListener('click', (event) => event.stopPropagation());

  els.transcriptScroll.addEventListener('scroll', onTranscriptScroll, { passive: true });
  els.goLiveBtn.addEventListener('click', goLive);

  root.addEventListener('click', (event) => {
    if (ui.shortcutsOpen && !event.target.closest('#shortcutsPop') && !event.target.closest('#shortcutBtn')) {
      closeShortcuts();
    }
    const stagePlay = event.target.closest('#stagePlayBtn');
    const focusToggle = event.target.closest('#focusBtn');
    if (focusToggle) {
      setFocusMode(!ui.focus);
      return;
    }
    if (stagePlay) {
      if (ui.mode === 'mic') return;
      const raw = playback.getTime();
      if (lastState?.ended || raw >= timeline.duration - 0.04) {
        ui.autoFollow = true;
        ui.transcriptFloor = 0;
        lastActiveIndex = null;
        lastPromptState = null;
        els.goLiveBtn.hidden = true;
        playback.restart();
      } else {
        playback.toggle();
      }
      return;
    }
    const pmBtn = event.target.closest('.pm-btn');
    if (pmBtn) {
      setPromptMode(pmBtn.dataset.promptMode);
      return;
    }
    const routeLink = event.target.closest('[data-route]');
    if (routeLink) {
      event.preventDefault();
      window.location.hash = `#/${routeLink.dataset.route}`;
      return;
    }
    const scenarioTab = event.target.closest('.scenario-tab');
    if (scenarioTab) {
      selectScenario(scenarioTab.dataset.scenario);
      return;
    }
    const panelTab = event.target.closest('.panel-tab');
    if (panelTab) {
      setRightTab(panelTab.dataset.panel);
      return;
    }
    const locateBtn = event.target.closest('[data-locate-term]');
    if (locateBtn) {
      locateTermInTranscript(locateBtn.dataset.locateTerm);
      return;
    }
    const spotCard = event.target.closest('.spot-card[data-spot-term]');
    if (spotCard && !event.target.closest('button, a')) {
      locateTermInTranscript(spotCard.dataset.spotTerm);
      return;
    }
    const pinBtn = event.target.closest('[data-pin-term]');
    if (pinBtn) {
      pinTerm(pinBtn.dataset.pinTerm);
      return;
    }
    const unpinBtn = event.target.closest('[data-action="unpin"]');
    if (unpinBtn) {
      unpinTerm();
      return;
    }
    const openBtn = event.target.closest('[data-open-term]');
    if (openBtn) {
      openTermDetail(openBtn.dataset.openTerm, openBtn);
      return;
    }
    const glossBtn = event.target.closest('[data-glossary-term]');
    if (glossBtn) {
      openTermDetail(glossBtn.dataset.glossaryTerm, glossBtn);
      return;
    }
    const termToken = event.target.closest('.term-token');
    if (termToken) {
      pinTerm(termToken.dataset.term);
      return;
    }
    const action = event.target.closest('[data-action]');
    if (action) {
      const kind = action.dataset.action;
      if (kind === 'empty-play') playback.play();
      else if (kind === 'replay') {
        ui.autoFollow = true;
        ui.transcriptFloor = 0;
        els.goLiveBtn.hidden = true;
        lastActiveIndex = null;
        lastPromptState = null;
        playback.restart();
      } else if (kind === 'switch-scenario') {
        const other = SCENARIOS.find((s) => s.id !== activeScenario.id);
        if (other) selectScenario(other.id);
      } else if (kind === 'download-schema') {
        downloadSessionSchema();
      } else if (kind === 'download-mic-schema') {
        downloadMicSession();
      } else if (kind === 'retry-mic-translation') {
        const idx = Number(action.dataset.index);
        if (Number.isInteger(idx) && mic.finals[idx]) translateMicFinal(mic.finals[idx]);
      } else if (kind === 'retry-mic-rewrite') {
        const idx = Number(action.dataset.index);
        if (Number.isInteger(idx) && mic.finals[idx]) rewriteMicFinal(mic.finals[idx]);
      }
    }
  });

  // 右栏术语库工具
  const searchInput = $('#panelSearch', root);
  searchInput.addEventListener('input', () => {
    ui.rightQuery = searchInput.value;
    renderRightGlossary();
  });
  const domainSelect = $('#panelDomain', root);
  domainSelect.addEventListener('change', () => {
    ui.rightDomain = domainSelect.value;
    renderRightGlossary();
  });
  const clipOnly = $('#panelClipOnly', root);
  clipOnly.addEventListener('change', () => {
    ui.rightClipOnly = clipOnly.checked;
    renderRightGlossary();
  });
}

function toggleShortcuts() {
  ui.shortcutsOpen = !ui.shortcutsOpen;
  els.shortcutsPop.hidden = !ui.shortcutsOpen;
  els.shortcutBtn.setAttribute('aria-expanded', String(ui.shortcutsOpen));
}

function closeShortcuts() {
  if (!ui.shortcutsOpen) return;
  ui.shortcutsOpen = false;
  els.shortcutsPop.hidden = true;
  els.shortcutBtn.setAttribute('aria-expanded', 'false');
}

function onGlobalKeydown(event) {
  if (!root || root.hidden) return;
  const modalOpen = isTermDetailOpen() || isPersonalizeOpen();
  if (modalOpen) return;
  const target = event.target;
  const tag = target && target.tagName ? target.tagName.toLowerCase() : '';
  const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || (target && target.isContentEditable);

  if (event.key === 'Escape') {
    if (ui.shortcutsOpen) {
      closeShortcuts();
      return;
    }
    if (ui.pinnedTermId) {
      unpinTerm();
      return;
    }
    return;
  }
  if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
  if ((tag === 'button' || tag === 'a') && (event.key === ' ' || event.key === 'Enter')) return;

  const key = event.key;
  if (event.code === 'Space' || key === ' ') {
    if (ui.mode === 'mic') return;
    event.preventDefault();
    playback.toggle();
    return;
  }
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    if (ui.mode === 'mic') return;
    event.preventDefault();
    const anchor = lastState?.ended ? timeline.duration : playback.getTime();
    seekTo(anchor + (key === 'ArrowLeft' ? -5 : 5));
    return;
  }
  if (key === 'r' || key === 'R') {
    if (ui.mode === 'mic') return;
    event.preventDefault();
    ui.autoFollow = true;
    ui.transcriptFloor = 0;
    els.goLiveBtn.hidden = true;
    lastActiveIndex = null;
    lastPromptState = null;
    playback.restart();
    return;
  }
  if (key >= '1' && key <= '4') {
    setSpeed(RATES[Number(key) - 1]);
    return;
  }
  if (key === 't' || key === 'T') {
    toggleZh();
    return;
  }
  if (key === 'v' || key === 'V') {
    event.preventDefault();
    toggleMute();
    return;
  }
  if (key === 'm' || key === 'M') {
    event.preventDefault();
    if (ui.mode === 'mic') stopMic();
    else enterMicMode();
    return;
  }
  if (key === 'f' || key === 'F') {
    event.preventDefault();
    setFocusMode(!ui.focus);
    return;
  }
  if (key === '?') {
    event.preventDefault();
    toggleShortcuts();
  }
}

/* ───────────────────────────── Init ───────────────────────────── */

export function initLive() {
  root = $('#view-live');
  if (!root || root.dataset.ready === 'true') return;
  root.dataset.ready = 'true';
  audioEl = $('#player');
  root.innerHTML = template();

  els = {
    sessionLine: $('#sessionLine', root),
    micBanner: $('#micBanner', root),
    console: $('#console', root),
    statusPill: $('#statusPill', root),
    statusText: $('#statusText', root),
    stagePlayBtn: $('#stagePlayBtn', root),
    stagePlayLabel: $('#stagePlayLabel', root),
    latencyChip: $('#latencyChip', root),
    latencyText: $('#latencyText', root),
    stageLang: $('#stageLang', root),
    transcriptScroll: $('#transcriptScroll', root),
    transcriptInner: $('#transcriptInner', root),
    transcriptEmpty: $('#transcriptEmpty', root),
    streamWaiting: $('#streamWaiting', root),
    sentences: $('#sentences', root),
    summarySlot: $('#summarySlot', root),
    micLines: $('#micLines', root),
    goLiveBtn: $('#goLiveBtn', root),
    panelBody: $('#panelBody', root),
    panelLive: $('#panelLive', root),
    panelGlossary: $('#panelGlossary', root),
    spotSlot: $('#spotSlot', root),
    recentStrip: $('#recentStrip', root),
    aheadSection: $('#aheadSection', root),
    aheadList: $('#aheadList', root),
    historyList: $('#historyList', root),
    historyHint: $('#historyHint', root),
    profileMode: $('#profileMode', root),
    panelTermList: $('#panelTermList', root),
    panelCount: $('#panelCount', root),
    transport: $('#transport', root),
    playBtn: $('#playBtn', root),
    restartBtn: $('#restartBtn', root),
    backBtn: $('#backBtn', root),
    forwardBtn: $('#forwardBtn', root),
    progressRange: $('#progressRange', root),
    termMarkers: $('#termMarkers', root),
    timeNow: $('#timeNow', root),
    timeTotal: $('#timeTotal', root),
    zhToggle: $('#zhToggle', root),
    micLang: $('#micLang', root),
    micBtn: $('#micBtn', root),
    micBtnLabel: $('#micBtnLabel', root),
    personalizeBtn: $('#personalizeBtn', root),
    focusBtn: $('#focusBtn', root),
    focusBtnLabel: $('#focusBtnLabel', root),
    shortcutBtn: $('#shortcutBtn', root),
    shortcutsPop: $('#shortcutsPop', root),
    muteBtn: $('#muteBtn', root),
    volumeRange: $('#volumeRange', root),
  };

  playback = createPlayback({
    audio: audioEl,
    onTick: handleTick,
    onPlayStateChange: handlePlayState,
    onError: handlePlaybackError,
    onEnded: handleEnded,
  });

  updateVolumeUI();
  updatePromptModeUI();
  updateFocusUI();
  selectedMicLang = loadSelectedMicLang();
  if (els.micLang) els.micLang.value = selectedMicLang;
  updateStageLang();
  const speechSupport = getSpeechSupport();
  if (!speechSupport.supported) {
    els.micBtn.classList.add('is-unsupported');
    els.micBtn.title = '实时麦克风 · 当前浏览器不支持 Web Speech API，请使用 Chrome / Edge；模拟演示不受影响';
  }
  initPersonalize({
    getSpeakerProfile: () => getCurrentSpeakerProfile(),
    onChange: () => updatePersonalizationUI(),
  });
  updatePersonalizationUI();
  bindControls();
  if (!shortcutsBound) {
    document.addEventListener('keydown', onGlobalKeydown);
    shortcutsBound = true;
  }
  selectScenario(TED_SCENARIO.id);
}

/** 供主路由在切回实时同传页时调用 */
export function refreshLive() {
  if (lastState && ui.mode === 'sim') renderAt(playback ? playback.getTime() : 0);
}

/** 从其他页面跳转前切换到指定场景（不自动播放） */
export function activateScenario(scenarioId) {
  if (!root) return;
  selectScenario(scenarioId);
}

/** 离开实时同传页时暂停音频/麦克风，避免在背景页继续采集或播放 */
export function suspendLive() {
  if (!root) return;
  if (ui.mode === 'mic') {
    exitMicMode({ silent: true });
  } else if (playback && ui.playing) {
    playback.pause();
  }
}
