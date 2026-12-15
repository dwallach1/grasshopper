import { instantMs } from './clock';
import type { DeskBundle, NarrationRecord, TimelineRecord } from './parse';
import { traced } from './trace';
import type { VoiceGlyph, VoiceKind, VoiceRow } from './types';
import { isForbiddenTradeText } from './voice-guard';

const VOICE_CAP = 12;

type VoiceMeta = { kind: VoiceKind; glyph: VoiceGlyph; thought: boolean };

function narrationMeta(kind: string): VoiceMeta | null {
  if (kind === 'fill') return { kind: 'fill', glyph: '○', thought: false };
  if (kind === 'decision') return { kind: 'decision', glyph: '○', thought: true };
  if (kind === 'lesson') return { kind: 'lesson', glyph: '◇', thought: true };
  if (kind === 'observation' || kind === 'thought' || kind === 'alert') return { kind: 'observation', glyph: '◇', thought: true };
  if (kind === 'hypothesis') return { kind: 'hypothesis', glyph: '△', thought: true };
  if (kind === 'mistake' || kind === 'blocker') return { kind: 'mistake', glyph: '✕', thought: true };
  if (kind === 'test_result') return { kind: 'test_passed', glyph: '✓', thought: true };
  return null;
}

function timelineMeta(kind: string): VoiceMeta | null {
  if (kind === 'lesson') return { kind: 'lesson', glyph: '◇', thought: true };
  if (kind === 'pass') return { kind: 'pass', glyph: '○', thought: true };
  if (kind === 'entry') return { kind: 'entry', glyph: '○', thought: true };
  if (kind === 'exit') return { kind: 'exit', glyph: '○', thought: true };
  return null;
}

function fromNarration(row: NarrationRecord): VoiceRow | null {
  const meta = narrationMeta(row.kind);
  if (meta === null) return null;
  if (isForbiddenTradeText(row.symbol, row.text)) return null;
  return {
    at: row.at,
    kind: meta.kind,
    glyph: meta.glyph,
    text: row.text,
    symbol: row.symbol,
    thought: meta.thought,
    traced: traced(row.text, row.table, row.id, 'text', row.at, null),
  };
}

function fromTimeline(row: TimelineRecord): VoiceRow | null {
  const meta = timelineMeta(row.kind);
  if (meta === null) return null;
  if (isForbiddenTradeText(row.symbol, row.detail)) return null;
  return {
    at: row.at,
    kind: meta.kind,
    glyph: meta.glyph,
    text: row.detail,
    symbol: row.symbol,
    thought: meta.thought,
    traced: traced(row.detail, row.refTable, row.refId, 'detail', row.at, null),
  };
}

/** Narration (including fills) and timeline lessons, passes, entries, and exits, newest first. */
export function mergeVoice(bundle: DeskBundle): VoiceRow[] {
  const rows: VoiceRow[] = [];
  for (const row of bundle.narration) {
    const voice = fromNarration(row);
    if (voice !== null) rows.push(voice);
  }
  for (const row of bundle.timeline) {
    const voice = fromTimeline(row);
    if (voice !== null) rows.push(voice);
  }
  rows.sort((left, right) => (instantMs(right.at) ?? 0) - (instantMs(left.at) ?? 0));
  const seen = new Set<string>();
  const out: VoiceRow[] = [];
  for (const row of rows) {
    const key = `${row.at}|${row.text.slice(0, 96)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

export function latestVoice(bundle: DeskBundle, limit = 2): VoiceRow[] {
  return mergeVoice(bundle).slice(0, limit);
}

export function voiceForHome(bundle: DeskBundle): VoiceRow[] {
  return mergeVoice(bundle).slice(0, VOICE_CAP);
}
