// Pure fixes: trim silence, loudness gain with a true-peak cap. See .kiro/specs/plusg/design.md "Fix".
import { LOUDNESS_TARGET_LUFS, THRESHOLDS, TRUE_PEAK_CEILING_DBTP } from "../rubric.ts";
import { analyze, type Analysis } from "./analyze.ts";
import { SILENCE_THRESHOLD_DBFS } from "./levels.ts";

export interface FixParams {
  trimStartSec: number;
  trimEndSec: number;
  gainDb: number;
}
export const NO_FIX: FixParams = { trimStartSec: 0, trimEndSec: 0, gainDb: 0 };

/** Silence kept after a trim. */
export const LEAD_PAD_SEC = 0.25;
export const TAIL_PAD_SEC = 0.5;
/** Guard below the ceiling for float32 and 16-bit rounding. */
export const PEAK_GUARD_DB = 0.01;

const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export interface TrimRecommendation {
  trimStartSec: number;
  trimEndSec: number;
}

/** Trims from measured silence. Zero on a side that is within its limit; zero for an all-silent track. */
export function recommendTrim(a: Analysis): TrimRecommendation {
  const allSilent = !fin(a.durationSec) || a.leadingSilenceSec >= a.durationSec;
  if (allSilent || !fin(a.leadingSilenceSec) || !fin(a.trailingSilenceSec)) return { trimStartSec: 0, trimEndSec: 0 };
  return {
    trimStartSec: a.leadingSilenceSec > THRESHOLDS.leadingSilenceMaxSec ? a.leadingSilenceSec - LEAD_PAD_SEC : 0,
    trimEndSec: a.trailingSilenceSec > THRESHOLDS.trailingSilenceMaxSec ? a.trailingSilenceSec - TAIL_PAD_SEC : 0,
  };
}

export interface GainResult {
  gainDb: number;
  /** True when the true-peak cap, not the loudness target, set the gain. */
  limitedByPeak: boolean;
}

/** R2.3: gain = min(target - measured, ceiling - true peak), less a small guard when the cap applies. */
export function computeGain(a: Analysis): GainResult {
  if (!fin(a.truePeakDbtp)) return { gainDb: 0, limitedByPeak: false };
  if (!fin(a.integratedLufs) || a.integratedLufs <= -70) {
    // Nothing passed the loudness gate (for example under 400 ms): never boost, but still honor the ceiling.
    const cap = TRUE_PEAK_CEILING_DBTP - a.truePeakDbtp - PEAK_GUARD_DB;
    return cap < 0 ? { gainDb: cap, limitedByPeak: true } : { gainDb: 0, limitedByPeak: false };
  }
  const toTarget = LOUDNESS_TARGET_LUFS - a.integratedLufs;
  const toCeiling = TRUE_PEAK_CEILING_DBTP - a.truePeakDbtp - PEAK_GUARD_DB;
  return toCeiling < toTarget ? { gainDb: toCeiling, limitedByPeak: true } : { gainDb: toTarget, limitedByPeak: false };
}

export function recommendLoudness(a: Analysis): boolean {
  if (!fin(a.integratedLufs) || a.integratedLufs <= -70 || !fin(a.truePeakDbtp)) return false;
  return Math.abs(a.integratedLufs - LOUDNESS_TARGET_LUFS) > THRESHOLDS.loudnessToleranceLu || a.truePeakDbtp > TRUE_PEAK_CEILING_DBTP;
}

/** Index range [first, last] of samples above the silence threshold on any channel, or null if none. */
export function audibleRange(channels: readonly Float32Array[]): { first: number; last: number } | null {
  const len = channels[0]?.length ?? 0;
  const limit = Math.pow(10, SILENCE_THRESHOLD_DBFS / 20);
  const loud = (n: number) => channels.some((ch) => Math.abs(ch[n] as number) > limit);
  let first = -1;
  for (let n = 0; n < len; n++) if (loud(n)) { first = n; break; }
  if (first < 0) return null;
  let last = first;
  for (let n = len - 1; n > first; n--) if (loud(n)) { last = n; break; }
  return { first, last };
}

/** R2.2: remove leading and trailing time, clamped so the first and last audible samples stay. Returns new arrays. */
export function applyTrim(channels: readonly Float32Array[], sampleRate: number, trimStartSec: number, trimEndSec: number): Float32Array[] {
  const len = channels[0]?.length ?? 0;
  const range = audibleRange(channels);
  if (!range) return channels.map((c) => c.slice());
  const want = (s: number) => (fin(s) && s > 0 ? Math.floor(s * sampleRate) : 0);
  const start = Math.min(want(trimStartSec), range.first);
  const end = len - Math.min(want(trimEndSec), len - 1 - range.last);
  return channels.map((c) => c.slice(start, end));
}

/** R2.6: scale by gainDb. Returns new arrays. */
export function applyGain(channels: readonly Float32Array[], gainDb: number): Float32Array[] {
  const g = fin(gainDb) ? Math.pow(10, gainDb / 20) : 1;
  return channels.map((c) => {
    const out = new Float32Array(c.length);
    for (let n = 0; n < c.length; n++) out[n] = (c[n] as number) * g;
    return out;
  });
}

export interface FixSelection {
  trim: boolean;
  loudness: boolean;
}
export interface FixResult {
  channels: Float32Array[];
  params: FixParams;
  /** R2.5: measurement of the fixed audio. */
  analysis: Analysis;
  limitedByPeak: boolean;
}

/** Render the selected fixes from the original and measure the result. `base` is the measurement of `channels`. */
export function runFixes(channels: readonly Float32Array[], sampleRate: number, base: Analysis, sel: FixSelection): FixResult {
  let cur: Float32Array[] = channels.slice();
  let analysis = base;
  const params = { ...NO_FIX };
  let limitedByPeak = false;
  if (sel.trim) {
    const t = recommendTrim(base);
    params.trimStartSec = t.trimStartSec;
    params.trimEndSec = t.trimEndSec;
    if (t.trimStartSec > 0 || t.trimEndSec > 0) {
      cur = applyTrim(cur, sampleRate, t.trimStartSec, t.trimEndSec);
      analysis = analyze(cur, sampleRate);
    }
  }
  if (sel.loudness) {
    const g = computeGain(analysis);
    params.gainDb = g.gainDb;
    limitedByPeak = g.limitedByPeak;
    if (g.gainDb !== 0) {
      cur = applyGain(cur, g.gainDb);
      analysis = analyze(cur, sampleRate);
    }
  }
  return { channels: cur, params, analysis, limitedByPeak };
}
