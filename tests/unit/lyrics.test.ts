// Derived from .kiro/specs/lyric-timing (R-LYR-1 to R-LYR-6) and plusg R2.7.
import { describe, expect, it } from "vitest";
import {
  exportCuesJson, importCuesJson, importStamped, nudge, parseLyrics, recordTap, resetTiming, shiftCues, toLyricsInput, normalizeCues, parseAny,
} from "../../src/shared/lyrics";

describe("parse", () => {
  it("one untimed cue per non-empty line", () => {
    expect(parseLyrics("a\n\n  b \r\n")).toEqual([{ time: null, text: "a" }, { time: null, text: "b" }]);
  });
  it("R-LYR-5 imports stamps and sorts them", () => {
    const c = importStamped("[00:10.50] two\n[00:01.25] one\n[01:00.00] three", 120);
    expect(c.map((x) => [x.time, x.text])).toEqual([[1.25, "one"], [10.5, "two"], [60, "three"]]);
  });
  it("clamps stamps to the duration", () => {
    expect(importStamped("[02:00.00] late", 30)[0]!.time).toBe(30);
  });
  it("parseAny picks by content", () => {
    expect(parseAny("plain", 10)[0]!.time).toBeNull();
    expect(parseAny("[00:02.00] x", 10)[0]!.time).toBe(2);
  });
});

describe("tap (R-LYR-1)", () => {
  it("times the next untimed line, then stops", () => {
    let c = parseLyrics("a\nb");
    c = recordTap(c, 1.5, 10);
    c = recordTap(c, 4, 10);
    expect(c.map((x) => x.time)).toEqual([1.5, 4]);
    expect(recordTap(c, 6, 10)).toEqual(c);
  });
  it("never goes before the previous cue", () => {
    const c = recordTap(recordTap(parseLyrics("a\nb"), 5, 10), 3, 10);
    expect(c.map((x) => x.time)).toEqual([5, 5]);
  });
});

describe("nudge (R-LYR-2)", () => {
  const base = normalizeCues([{ time: 1, text: "a" }, { time: 1.1, text: "b" }, { time: 3, text: "c" }], 10);
  it("moves by 50 ms", () => {
    expect(nudge(base, 2, 0.05, 10)[2]!.time).toBe(3.05);
    expect(nudge(base, 2, -0.05, 10)[2]!.time).toBe(2.95);
  });
  it("stays between neighbours", () => {
    expect(nudge(base, 1, 5, 10)[1]!.time).toBe(3);
    expect(nudge(base, 1, -5, 10)[1]!.time).toBe(1);
    expect(nudge(base, 0, -5, 10)[0]!.time).toBe(0);
    expect(nudge(base, 2, 99, 10)[2]!.time).toBe(10);
  });
  it("ignores untimed lines", () => {
    const c = parseLyrics("a");
    expect(nudge(c, 0, 0.05, 10)).toEqual(c);
  });
});

describe("shift (R-LYR-6)", () => {
  it("subtracts the trim start and stays non-negative", () => {
    const c = shiftCues([{ time: 1, text: "a" }, { time: 5, text: "b" }], 2, 8);
    expect(c.map((x) => x.time)).toEqual([0, 3]);
  });
});

describe("misc", () => {
  it("reset keeps text", () => {
    expect(resetTiming([{ time: 2, text: "a" }])).toEqual([{ time: null, text: "a" }]);
  });
  it("JSON round trip in the fixture shape", () => {
    const c = normalizeCues([{ time: 1.5, text: "a" }, { time: 2.25, text: "b" }, { time: null, text: "c" }], 10);
    const json = exportCuesJson(c, "x.wav");
    expect(JSON.parse(json).lines[0]).toEqual({ startMs: 1500, text: "a" });
    expect(importCuesJson(json, 10)).toEqual(c.slice(0, 2));
    expect(toLyricsInput(c).lines).toHaveLength(2);
  });
  it("rejects bad JSON", () => {
    expect(() => importCuesJson("nope", 10)).toThrow();
    expect(() => importCuesJson("{}", 10)).toThrow();
  });
});
