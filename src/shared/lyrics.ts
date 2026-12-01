// Lyric cues per .kiro/specs/lyric-timing. Pure, no I/O. Times are seconds, rounded to whole ms.
import type { LyricsInput } from "./score.ts";

/** time is null while a line has no cue yet. */
export interface Cue {
  time: number | null;
  text: string;
}

export const NUDGE_STEP_SEC = 0.05;

const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const ms = (s: number) => Math.round(s * 1000) / 1000;

/** Single place that guarantees R-LYR-3: timed cues are non-negative, non-decreasing and at most `duration`. */
export function normalizeCues(cues: readonly Cue[], duration: number): Cue[] {
  const max = fin(duration) && duration > 0 ? duration : 0;
  let prev = 0;
  return cues.map((c) => {
    if (!fin(c.time)) return { time: null, text: c.text };
    const t = Math.min(max, ms(Math.max(prev, 0, c.time)));
    prev = t;
    return { time: t, text: c.text };
  });
}

/** One line per non-empty line, all untimed. */
export function parseLyrics(text: string): Cue[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== "")
    .map((l) => ({ time: null, text: l }));
}

const STAMP = /^\s*\[(\d{1,3}):(\d{1,2}(?:\.\d{1,3})?)\]\s*(.*)$/;

/** True when at least one non-empty line starts with a [mm:ss.xx] stamp. */
export function hasStamps(text: string): boolean {
  return text.split(/\r?\n/).some((l) => STAMP.test(l));
}

/** Import `[mm:ss.xx]` lines. Lines without a stamp are kept untimed. Stamped lines are sorted (stable). */
export function importStamped(text: string, duration: number): Cue[] {
  const timed: Cue[] = [];
  const untimed: Cue[] = [];
  for (const raw of text.split(/\r?\n/)) {
    if (raw.trim() === "") continue;
    const mt = STAMP.exec(raw);
    if (mt) {
      const t = Number(mt[1]) * 60 + Number(mt[2]);
      if (mt[3]!.trim() !== "" && fin(t)) timed.push({ time: t, text: mt[3]!.trim() });
    } else untimed.push({ time: null, text: raw.trim() });
  }
  timed.sort((a, b) => (a.time as number) - (b.time as number));
  return normalizeCues([...timed, ...untimed], duration);
}

/** Plain or stamped lyrics, whichever the text is. */
export function parseAny(text: string, duration: number): Cue[] {
  return hasStamps(text) ? importStamped(text, duration) : parseLyrics(text);
}

/** R-LYR-1: give the playhead time to the first untimed line. No-op when every line is timed. */
export function recordTap(cues: readonly Cue[], timeSec: number, duration: number): Cue[] {
  const i = cues.findIndex((c) => c.time === null);
  if (i < 0 || !fin(timeSec)) return cues.slice();
  const next = cues.map((c, k) => (k === i ? { ...c, time: timeSec } : c));
  return normalizeCues(next, duration);
}

/** R-LYR-2: move one cue by deltaSec, kept between the nearest timed neighbours. */
export function nudge(cues: readonly Cue[], index: number, deltaSec: number, duration: number): Cue[] {
  const c = cues[index];
  if (!c || !fin(c.time) || !fin(deltaSec)) return cues.slice();
  let lo = 0;
  for (let k = index - 1; k >= 0; k--) if (fin(cues[k]!.time)) { lo = cues[k]!.time as number; break; }
  let hi = fin(duration) && duration > 0 ? duration : 0;
  for (let k = index + 1; k < cues.length; k++) if (fin(cues[k]!.time)) { hi = Math.min(hi, cues[k]!.time as number); break; }
  const t = Math.min(hi, Math.max(lo, c.time + deltaSec));
  return normalizeCues(cues.map((x, k) => (k === index ? { ...x, time: t } : x)), duration);
}

/** R-LYR-6: subtract the trim start; cues before it land at 0. `newDuration` is the trimmed length. */
export function shiftCues(cues: readonly Cue[], trimStartSec: number, newDuration: number): Cue[] {
  const d = fin(trimStartSec) ? trimStartSec : 0;
  return normalizeCues(cues.map((c) => (fin(c.time) ? { ...c, time: Math.max(0, c.time - d) } : c)), newDuration);
}

/** Clear every cue, keep the text. */
export function resetTiming(cues: readonly Cue[]): Cue[] {
  return cues.map((c) => ({ time: null, text: c.text }));
}

/** Input for scoreTrack: timed lines only. */
export function toLyricsInput(cues: readonly Cue[]): LyricsInput {
  return { lines: cues.filter((c) => fin(c.time)).map((c) => ({ startMs: Math.round((c.time as number) * 1000), text: c.text })) };
}

export function cuesFromInput(input: LyricsInput | null | undefined, duration: number): Cue[] {
  const lines = Array.isArray(input?.lines) ? input.lines : [];
  return normalizeCues(lines.filter((l) => typeof l?.text === "string").map((l) => ({ time: fin(l.startMs) ? l.startMs / 1000 : null, text: l.text })), duration);
}

/** JSON export in the shape of fixtures/sample.cues.json. Untimed lines are omitted. */
export function exportCuesJson(cues: readonly Cue[], file = "track"): string {
  return JSON.stringify({ file, lines: toLyricsInput(cues).lines }, null, 2);
}

/** Import JSON of that shape. Throws on malformed input. */
export function importCuesJson(json: string, duration: number): Cue[] {
  let data: unknown;
  try { data = JSON.parse(json); } catch { throw new Error("That is not valid JSON."); }
  const lines = (data as { lines?: unknown } | null)?.lines;
  if (!Array.isArray(lines)) throw new Error("Expected an object with a lines array.");
  return cuesFromInput({ lines: lines.filter((l) => l && typeof l.text === "string") }, duration);
}

export function formatCueTime(t: number | null): string {
  if (!fin(t)) return "no time";
  const m = Math.floor(t / 60);
  return `${String(m).padStart(2, "0")}:${(t - m * 60).toFixed(2).padStart(5, "0")}`;
}
