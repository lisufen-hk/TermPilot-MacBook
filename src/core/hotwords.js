/**
 * 热词（hotwords）导出：把术语库的英文全称、缩写与变体展开成 ASR 可用的热词列表。
 * 模拟匹配阶段直接复用同一套别名；接入真实 ASR 时作为 hotwords / initial_prompt。
 * 注意：热词只影响「识别偏置」，术语抽取、翻译与难度判断仍由 matcher / 术语库完成。
 */
import { aliasesForTerm, normalizeAlias } from './matcher.js';

/**
 * @param {Array} glossary
 * @returns {Array<{hotword:string, normalized:string, term_id:string, kind:'en'|'abbr'|'variant', domain:string, difficulty:number, attested:boolean}>}
 */
export function buildHotwords(glossary = []) {
  const entries = [];
  const seen = new Set();
  for (const term of glossary) {
    const enNorm = normalizeAlias(term.en);
    const abbrNorm = term.abbr ? normalizeAlias(term.abbr) : '';
    for (const alias of aliasesForTerm(term)) {
      if (seen.has(alias.norm)) continue;
      seen.add(alias.norm);
      let kind = 'variant';
      if (alias.norm === enNorm) kind = 'en';
      else if (abbrNorm && alias.norm === abbrNorm) kind = 'abbr';
      entries.push({
        hotword: alias.raw,
        normalized: alias.norm,
        term_id: term.id,
        kind,
        domain: term.domain,
        difficulty: term.difficulty,
        attested: Boolean(term.attested),
      });
    }
  }
  return entries;
}

export function hotwordStats(entries = []) {
  const terms = new Set();
  let withAbbr = 0;
  let multiWord = 0;
  for (const e of entries) {
    terms.add(e.term_id);
    if (e.kind === 'abbr') withAbbr += 1;
    if (e.normalized.includes(' ')) multiWord += 1;
  }
  return { terms: terms.size, hotwords: entries.length, withAbbr, multiWord };
}

/** 纯文本热词表：一行一个热词，可直接作为 ASR 的 hotword 列表或 Whisper initial_prompt 片段。 */
export function hotwordsText(entries = []) {
  return entries.map((e) => e.hotword).join('\n') + (entries.length ? '\n' : '');
}
