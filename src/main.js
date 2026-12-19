import { $, $$ } from './ui/helpers.js';
import { initI18n } from './i18n.js';
import { initLive, refreshLive, suspendLive } from './ui/live.js';
import { initGlossary } from './ui/glossary.js';
import { initCorpus } from './ui/corpus.js';
import { initResearch } from './ui/research.js';

const ROUTES = {
  live: { view: 'view-live', title: '实时同传' },
  glossary: { view: 'view-glossary', title: '术语库' },
  corpus: { view: 'view-corpus', title: '语料与标注' },
  research: { view: 'view-research', title: '研究评估' },
};

let currentRoute = null;

function parseRoute() {
  const raw = (window.location.hash || '').replace(/^#\/?/, '').split('?')[0].trim();
  if (raw === 'pitch') return 'research'; // 兼容旧链接
  return Object.hasOwn(ROUTES, raw) ? raw : 'live';
}

function showRoute(route, { scroll = true } = {}) {
  const next = Object.hasOwn(ROUTES, route) ? route : 'live';
  if (currentRoute === next) {
    if (scroll) window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    return;
  }
  if (currentRoute === 'live' && next !== 'live') suspendLive();

  currentRoute = next;
  document.body.dataset.activeView = next;
  for (const [key, meta] of Object.entries(ROUTES)) {
    const section = document.getElementById(meta.view);
    if (section) section.hidden = key !== next;
  }
  $$('.nav-btn').forEach((btn) => {
    if (btn.dataset.route === next) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  document.title = `${ROUTES[next].title} · TermPilot 同传术语副驾`;
  if (scroll) window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  if (next === 'live') {
    // 等布局恢复可见后再刷新一次，保证滚动定位与进度显示正确
    requestAnimationFrame(() => refreshLive());
  }
}

function navigate(route) {
  const target = `#/${route}`;
  if (window.location.hash === target) {
    showRoute(route);
  } else {
    window.location.hash = target;
  }
}

function init() {
  initI18n();
  initLive();
  initGlossary();
  initCorpus();
  initResearch();

  // 顶栏品牌与导航
  $$('[data-route]').forEach((node) => {
    if (node.closest('#view-live')) return; // 实时同传页内部链接另行处理
    node.addEventListener('click', (event) => {
      event.preventDefault();
      navigate(node.dataset.route);
    });
  });

  window.addEventListener('hashchange', () => {
    showRoute(parseRoute());
  });

  showRoute(parseRoute(), { scroll: false });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
