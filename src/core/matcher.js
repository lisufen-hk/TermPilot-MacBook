/**
 * 术语匹配核心（纯函数，无 DOM 依赖）。
 * 浏览器模拟播放、麦克风实时识别和 Node 测试共用同一套逻辑。
 */

/** 归一化文本；只做等长替换（弯引号、破折号、连字符、不间断空格），保证下标可直接回切原文。 */
export function normalizeForMatch(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[-\u2010-\u2015\u2212]/g, ' ')
    .replace(/\u00a0/g, ' ');
}

export function normalizeAlias(alias) {
  return normalizeForMatch(alias).trim().replace(/\s+/g, ' ');
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isWordChar(ch) {
  return ch !== undefined && /[a-z0-9]/.test(ch);
}

/** 从一条术语生成去重后的别名列表（英文全称、缩写、变体）。 */
export function aliasesForTerm(term) {
  const raw = [term.en, term.abbr, ...(term.variants || [])];
  const seen = new Set();
  const aliases = [];
  for (const value of raw) {
    if (typeof value !== 'string') continue;
    const norm = normalizeAlias(value);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    aliases.push({ raw: value.trim(), norm });
  }
  return aliases;
}

/**
 * 预编译术语匹配器。
 * @param {Array<{id:string,en:string,abbr?:string,variants?:string[]}>} glossary
 */
export function createMatcher(glossary = []) {
  const terms = new Map();
  for (const term of glossary) {
    if (term && term.id) terms.set(term.id, term);
  }
  const aliasEntries = [];
  const ownerByAlias = new Map();

  for (const term of glossary) {
    for (const alias of aliasesForTerm(term)) {
      const owner = ownerByAlias.get(alias.norm);
      if (owner && owner !== term.id) {
        throw new Error(`Duplicate alias "${alias.raw}" shared by "${owner}" and "${term.id}"`);
      }
      if (owner) continue; // 同一条术语内部的重复别名，静默去重
      ownerByAlias.set(alias.norm, term.id);
      const body = alias.norm.split(' ').map(escapeRegExp).join('\\s+');
      aliasEntries.push({
        termId: term.id,
        alias: alias.norm,
        length: alias.norm.length,
        regex: new RegExp(body, 'g'),
      });
    }
  }

  // 长别名优先（仅用于同起点排序；跨起点的重叠由后面的贪心非重叠逻辑处理）
  aliasEntries.sort((a, b) => b.length - a.length || a.termId.localeCompare(b.termId));

  function find(text) {
    if (typeof text !== 'string' || text.length === 0 || aliasEntries.length === 0) return [];
    const normalized = normalizeForMatch(text);
    const candidates = [];
    for (const entry of aliasEntries) {
      entry.regex.lastIndex = 0;
      let m;
      while ((m = entry.regex.exec(normalized)) !== null) {
        const start = m.index;
        const end = start + m[0].length;
        if (isWordChar(normalized[start - 1]) || isWordChar(normalized[end])) continue;
        candidates.push({
          termId: entry.termId,
          start,
          end,
          text: text.slice(start, end),
          alias: entry.alias,
        });
        if (m[0].length === 0) entry.regex.lastIndex += 1;
      }
    }

    // 起点靠前优先；同起点时长者优先；再按 termId 保证稳定
    candidates.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start) || a.termId.localeCompare(b.termId));

    const accepted = [];
    let lastEnd = -1;
    for (const c of candidates) {
      if (c.start < lastEnd) continue;
      accepted.push(c);
      lastEnd = c.end;
    }
    return accepted;
  }

  function segments(text) {
    const matches = find(text);
    const out = [];
    let cursor = 0;
    for (const m of matches) {
      if (m.start > cursor) {
        out.push({ type: 'text', text: text.slice(cursor, m.start), start: cursor, end: m.start });
      }
      out.push({ type: 'term', text: text.slice(m.start, m.end), start: m.start, end: m.end, termId: m.termId });
      cursor = m.end;
    }
    if (cursor < text.length) {
      out.push({ type: 'text', text: text.slice(cursor), start: cursor, end: text.length });
    }
    return out;
  }

  function count(text) {
    const counts = {};
    for (const m of find(text)) counts[m.termId] = (counts[m.termId] || 0) + 1;
    return counts;
  }

  return { find, segments, count, aliases: aliasEntries.map((e) => ({ termId: e.termId, alias: e.alias })), terms };
}
