import type { SheetInput } from "../../src/shared/onesheet";

export function sampleSheet(over: Partial<SheetInput> = {}): SheetInput {
  return {
    title: "Paper Boats (sample)",
    artist: "PlusG demo",
    writers: "PlusG demo",
    durationSec: 125.34,
    track: {
      total: 87,
      categories: [
        { id: "loudness", name: "Loudness and peak", weight: 25, mark: 24.5, reason: "-14.2 LUFS vs -14 target; true peak -1.5 dBTP vs -1 ceiling; no clipped samples.", measured: [{ name: "Integrated loudness", value: -14.2, unit: "LUFS" }, { name: "True peak", value: -1.5, unit: "dBTP" }, { name: "Clipped samples", value: 0, unit: "samples" }] },
        { id: "edges", name: "Clean start and end", weight: 15, mark: 15, reason: "Leading silence 0.10 s (limit 1); trailing silence 0.20 s (limit 3).", measured: [{ name: "Leading silence", value: 0.1, unit: "s" }, { name: "Trailing silence", value: 0.2, unit: "s" }] },
        { id: "lyrics", name: "Lyric completeness and sync", weight: 25, mark: 20, reason: "8 lines cover 80.0% of the track.", measured: [{ name: "Lines", value: 8, unit: "lines" }, { name: "Cue coverage", value: 80, unit: "%" }] },
        { id: "metadata", name: "Metadata readiness", weight: 15, mark: 15, reason: "Title, artist and writers are set.", measured: [{ name: "Fields present", value: 3, unit: "of 3" }] },
        { id: "ending", name: "Length and ending", weight: 20, mark: 12.5, reason: "Duration 125.3 s; last 500 ms at -40.0 dBFS.", measured: [{ name: "Duration", value: 125.3, unit: "s" }, { name: "Ending level", value: -40, unit: "dBFS" }, { name: "Missing", value: null, unit: "dBFS" }] },
      ],
    },
    fixes: { applied: true, trim: true, loudness: true, scoreBefore: 71 },
    rubricVersion: "v1",
    date: "2026-12-01",
    ...over,
  };
}
