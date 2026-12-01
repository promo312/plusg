// Pure helpers for the Release panel previews (T9, T10). No DOM.
import { CdgDecoder } from "./cdg/decode.ts";
import { SCREEN_W, packetAtTime } from "./cdg/format.ts";
import type { Cue } from "./lyrics.ts";

/** Lines around the playhead. Untimed cues are skipped. Empty strings mean "nothing to show". */
export interface LyricWindow {
  prev: string;
  current: string;
  next: string;
}

/** Index (into the timed cues only) of the last cue with time <= t, or -1 before the first cue. */
export function currentCueIndex(cues: readonly Cue[], timeSec: number): number {
  const timed = cues.filter((c) => c.time !== null && Number.isFinite(c.time));
  let found = -1;
  for (let i = 0; i < timed.length; i++) {
    if ((timed[i]!.time as number) <= timeSec) found = i;
    else break;
  }
  return found;
}

export function lyricWindow(cues: readonly Cue[], timeSec: number): LyricWindow {
  const timed = cues.filter((c) => c.time !== null && Number.isFinite(c.time));
  const i = currentCueIndex(cues, timeSec);
  return { prev: timed[i - 1]?.text ?? "", current: timed[i]?.text ?? "", next: timed[i + 1]?.text ?? "" };
}

/**
 * Bring `decoder` to the state at `timeSec` over `stream`, reusing its state when time moves forward
 * and restarting from packet 0 on a seek back. Returns the number of packets applied in this call.
 */
export function syncDecoder(decoder: CdgDecoder, stream: Uint8Array, timeSec: number): number {
  const before = decoder.position;
  const target = packetAtTime(timeSec);
  decoder.seekPacket(stream, target);
  return target < before ? decoder.position : decoder.position - before;
}

/** Largest whole-number scale of the 300 px screen that fits `availablePx`, or null when it does not fit once. */
export function integerScale(availablePx: number): number | null {
  if (!Number.isFinite(availablePx) || availablePx < SCREEN_W) return null;
  return Math.floor(availablePx / SCREEN_W);
}

const base = (name: string) => {
  const stem = name.replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "").replace(/[^\w.\- ()]+/g, "_").trim();
  return stem || "track";
};

/** File name stem without directory, extension or characters that trip file systems. */
export const baseName = base;

/** File names that a player can pair: same base name, `.cdg` beside the audio. */
export function pairedNames(trackName: string, fixed: boolean): { cdg: string; audio: string } {
  const stem = base(trackName);
  const ext = /\.(wav|mp3)$/i.exec(trackName)?.[1]?.toLowerCase() ?? "wav";
  return { cdg: `${stem}.cdg`, audio: `${stem}.${fixed ? "wav" : ext}` };
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}
