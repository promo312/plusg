// Pure helpers for the preview clip export (R3.5, R-UI-5). No DOM.

export const CLIP_MAX_SEC = 30;
/** A playhead closer to the end than this restarts the clip at 0. */
export const CLIP_MIN_REMAINING_SEC = 1;

export interface ClipWindow {
  start: number;
  end: number;
  length: number;
}

/** The clip starts at the playhead and lasts at most `CLIP_MAX_SEC`. Near the end it starts at 0. */
export function clipWindow(positionSec: number, durationSec: number): ClipWindow {
  const dur = Number.isFinite(durationSec) ? Math.max(0, durationSec) : 0;
  let start = Number.isFinite(positionSec) ? Math.max(0, positionSec) : 0;
  if (dur - start < Math.min(CLIP_MIN_REMAINING_SEC, dur)) start = 0;
  const end = Math.min(dur, start + CLIP_MAX_SEC);
  return { start, end, length: end - start };
}

/** WebM first, then MP4 for browsers that record only MP4. */
export const CLIP_MIME_CANDIDATES = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4",
] as const;

export function chooseClipMime(isSupported: (mime: string) => boolean): { mime: string; ext: "webm" | "mp4" } | null {
  for (const mime of CLIP_MIME_CANDIDATES) {
    let ok = false;
    try {
      ok = isSupported(mime);
    } catch {
      ok = false;
    }
    if (ok) return { mime, ext: mime.startsWith("video/mp4") ? "mp4" : "webm" };
  }
  return null;
}

export function clipFileName(base: string, view: "retro" | "modern", ext: "webm" | "mp4"): string {
  return `${base}.${view}-clip.${ext}`;
}
