/**
 * 统一转写数据结构（Who / When / What）：{speaker, start_ms, end_ms, text, terms[]}。
 * 左侧时间轴、说话人显示、回放、小结下载与 exports/transcript-schema.json 共用这一份构造逻辑。
 * 同时集中定义「模拟实时」管线的固定延迟常量（供实时同传页、卡片延迟指标与导出复用）。
 */

export const SCHEMA_ID = 'termpilot.transcript.v1';

/** 模拟实时管线的固定延迟（秒）：先转写，再滞后 0.3s 给出术语提示 */
export const SIM_LAG_TRANSCRIPT = 1.2;
export const SIM_LAG_PROMPT = 0.3;
export const PROMPT_LATENCY_MS = Math.round(SIM_LAG_PROMPT * 1000);

function participantsFor(scenario) {
  const listed = Array.isArray(scenario.speakers) ? scenario.speakers : [];
  const byName = new Map();
  const participants = [];
  for (const s of scenario.sentences || []) {
    if (!s.speaker || byName.has(s.speaker)) continue;
    const id = `spk-${String(participants.length + 1).padStart(2, '0')}`;
    byName.set(s.speaker, id);
    const match = listed.find((p) => p.name === s.speaker);
    participants.push({ id, name: s.speaker, role: s.speakerRole || match?.role || '' });
  }
  return { participants, byName };
}

function toMap(glossaryById) {
  if (glossaryById instanceof Map) return glossaryById;
  if (Array.isArray(glossaryById)) return new Map(glossaryById.map((t) => [t.id, t]));
  return new Map();
}

function termRecords(sentence, glossaryById) {
  const tokens = sentence.tokens || [];
  const span = sentence.end - sentence.start;
  return sentence.hits.map((hit) => {
    const term = glossaryById.get(hit.termId);
    const startMs = Math.round(hit.time * 1000);
    const wordCount = Math.max(1, String(hit.text || '').trim().split(/\s+/).length);
    const endFraction = tokens.length ? Math.min(1, (hit.wordIndex + wordCount) / tokens.length) : 1;
    const rawEndMs = Math.round((sentence.start + endFraction * span) * 1000);
    const endMs = Math.max(startMs, Math.min(Math.round(sentence.end * 1000), rawEndMs));
    return {
      term_id: hit.termId,
      surface: hit.text,
      start_ms: startMs,
      end_ms: endMs,
      prompt_latency_ms: PROMPT_LATENCY_MS,
      en: term?.en || '',
      zh_mandarin: term?.zhMandarin || '',
      zh_cantonese: term?.zhCantonese || '',
      domain: term?.domain || '',
      context: hit.context
        ? {
            kind: hit.context.kind,
            label: hit.context.label,
            confidence: hit.context.confidence,
            detail: hit.context.detail,
            evidence: hit.context.evidence || [],
          }
        : null,
    };
  });
}

/**
 * @param {object} scenario data/scenarios.js 中的场景
 * @param {ReturnType<import('./timeline.js').buildTimeline>} timeline
 * @param {Map<string,object>|Array} glossaryById
 */
export function buildTranscriptSchema(scenario, timeline, glossaryById = new Map()) {
  const byId = toMap(glossaryById);
  const { participants, byName } = participantsFor(scenario);
  return {
    schema: SCHEMA_ID,
    scenario: {
      id: scenario.id,
      kind: scenario.kind || null,
      region: scenario.region || null,
      title: scenario.title,
      title_en: scenario.titleEn || '',
      language: scenario.language || 'en',
      duration_ms: Math.round((timeline?.duration ?? scenario.duration) * 1000),
      audio: scenario.audio || '',
      source_url: scenario.sourceUrl || '',
      source_label: scenario.sourceLabel || '',
      video_url: scenario.videoUrl || '',
      published_date: scenario.publishedDate || '',
      license: scenario.license || '',
      notice: scenario.notice || '',
    },
    participants,
    segments: (timeline?.sentences || []).map((s) => ({
      id: s.id,
      speaker_id: byName.get(s.speaker) || '',
      speaker: s.speaker,
      speaker_role: s.speakerRole || '',
      start_ms: Math.round(s.start * 1000),
      end_ms: Math.round(s.end * 1000),
      text: s.en,
      zh_reference: s.zh || '',
      difficulty: s.difficulty ?? null,
      terms: termRecords(s, byId),
    })),
  };
}
