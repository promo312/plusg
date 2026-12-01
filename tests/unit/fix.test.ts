import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { analyze } from "../../src/shared/audio/analyze";
import { applyGain, applyTrim, computeGain, recommendLoudness, recommendTrim, runFixes, audibleRange } from "../../src/shared/audio/fix";
import { encodeWav16 } from "../../src/shared/audio/wav";
import { scoreTrack } from "../../src/shared/score";
import { readWav } from "../helpers/wav";
import type { Analysis } from "../../src/shared/audio/analyze";

const base: Analysis = {
  sampleRate: 44100, channels: 1, durationSec: 10, integratedLufs: -20, loudnessRangeLu: 3, truePeakDbtp: -10,
  samplePeakDbfs: -10, clippedSamples: 0, leadingSilenceSec: 0, trailingSilenceSec: 0, endingLevelDbfs: -30,
};

describe("computeGain (R2.3, R2.4)", () => {
  it("uses the target when headroom allows", () => {
    expect(computeGain(base)).toEqual({ gainDb: 6, limitedByPeak: false });
  });
  it("is capped by the ceiling", () => {
    const g = computeGain({ ...base, truePeakDbtp: -3 });
    expect(g.limitedByPeak).toBe(true);
    expect(g.gainDb).toBeCloseTo(2 - 0.01, 9);
  });
  it("is negative for loud audio and zero for no signal", () => {
    expect(computeGain({ ...base, integratedLufs: -8, truePeakDbtp: -4 }).gainDb).toBe(-6);
    expect(computeGain({ ...base, integratedLufs: -70, truePeakDbtp: -Infinity }).gainDb).toBe(0);
    expect(computeGain({ ...base, integratedLufs: -70, truePeakDbtp: -30 }).gainDb).toBe(0);
    expect(computeGain({ ...base, integratedLufs: -70, truePeakDbtp: 1 }).gainDb).toBeCloseTo(-2.01, 9);
  });
  it("recommends loudness only outside tolerance or above the ceiling", () => {
    expect(recommendLoudness(base)).toBe(true);
    expect(recommendLoudness({ ...base, integratedLufs: -14.5, truePeakDbtp: -2 })).toBe(false);
    expect(recommendLoudness({ ...base, integratedLufs: -14, truePeakDbtp: 0.5 })).toBe(true);
  });
});

describe("trim (R2.2)", () => {
  const sr = 1000;
  const sig = (lead: number, body: number, tail: number) => {
    const x = new Float32Array(lead + body + tail);
    for (let i = 0; i < body; i++) x[lead + i] = 0.5;
    return [x];
  };
  it("recommends only for sides over their limit", () => {
    const r = recommendTrim({ ...base, leadingSilenceSec: 4, trailingSilenceSec: 2 });
    expect(r.trimStartSec).toBeCloseTo(3.75);
    expect(r.trimEndSec).toBe(0);
    expect(recommendTrim({ ...base, leadingSilenceSec: 10, trailingSilenceSec: 0 })).toEqual({ trimStartSec: 0, trimEndSec: 0 });
  });
  it("removes the requested time and keeps the audible span", () => {
    const out = applyTrim(sig(2000, 500, 4000), sr, 1.75, 3.5);
    expect(out[0]!.length).toBe(250 + 500 + 500);
    expect(audibleRange(out)).toEqual({ first: 250, last: 749 });
  });
  it("never cuts into audio even when asked to", () => {
    const out = applyTrim(sig(100, 50, 100), sr, 60, 60);
    expect(audibleRange(out)).toEqual({ first: 0, last: 49 });
    expect(out[0]!.length).toBe(50);
  });
  it("leaves all-silent audio whole", () => {
    expect(applyTrim([new Float32Array(100)], sr, 1, 1)[0]!.length).toBe(100);
  });
});

describe("applyGain", () => {
  it("scales without touching the input", () => {
    const x = new Float32Array([0.5, -0.25]);
    const y = applyGain([x], 6.020599913279624)[0]!;
    expect(y[0]).toBeCloseTo(1, 6);
    expect(y[1]).toBeCloseTo(-0.5, 6);
    expect(x[0]).toBe(0.5);
  });
});

describe("encodeWav16", () => {
  it("writes a 44-byte header and interleaved samples", () => {
    const w = encodeWav16([new Float32Array([0, 1, -1, 2]), new Float32Array([0.5, 0, 0, NaN])], 48000);
    const v = new DataView(w.buffer);
    const tag = (o: number) => String.fromCharCode(...w.subarray(o, o + 4));
    expect(w.length).toBe(44 + 4 * 2 * 2);
    expect([tag(0), tag(8), tag(12), tag(36)]).toEqual(["RIFF", "WAVE", "fmt ", "data"]);
    expect(v.getUint32(4, true)).toBe(w.length - 8);
    expect(v.getUint16(20, true)).toBe(1);
    expect(v.getUint16(22, true)).toBe(2);
    expect(v.getUint32(24, true)).toBe(48000);
    expect(v.getUint32(28, true)).toBe(48000 * 4);
    expect(v.getUint16(32, true)).toBe(4);
    expect(v.getUint16(34, true)).toBe(16);
    expect(v.getUint32(40, true)).toBe(16);
    expect(v.getInt16(44, true)).toBe(0);
    expect(v.getInt16(46, true)).toBe(16384);
    expect(v.getInt16(48, true)).toBe(32767);
    expect(v.getInt16(52, true)).toBe(-32768);
    expect(v.getInt16(58, true)).toBe(0);
  });
  it("round-trips through the test reader", async () => {
    const { writeFileSync, mkdtempSync, rmSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const dir = mkdtempSync(join(tmpdir(), "plusg-wav-"));
    try {
      const p = join(dir, "t.wav");
      writeFileSync(p, encodeWav16([new Float32Array([0.25, -0.5])], 44100));
      const r = readWav(p);
      expect(r.sampleRate).toBe(44100);
      expect(r.channels[0]![1]).toBeCloseTo(-0.5, 4);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("fixtures (R2.5)", () => {
  const FIX = join(__dirname, "../../fixtures");
  it("bad.wav scores higher after fixes, from a new measurement", () => {
    const w = readWav(join(FIX, "bad.wav"));
    const a = analyze(w.channels, w.sampleRate);
    const r = runFixes(w.channels, w.sampleRate, a, { trim: true, loudness: true });
    expect(r.analysis).not.toEqual(a);
    expect(r.analysis.truePeakDbtp).toBeLessThanOrEqual(-1);
    expect(r.analysis.leadingSilenceSec).toBeLessThan(a.leadingSilenceSec);
    const before = scoreTrack(a, null, {}).total;
    const after = scoreTrack(r.analysis, null, {}).total;
    expect(after).toBeGreaterThan(before);
  });
  it("reverting is rendering with nothing selected", () => {
    const w = readWav(join(FIX, "bad.wav"));
    const a = analyze(w.channels, w.sampleRate);
    const r = runFixes(w.channels, w.sampleRate, a, { trim: false, loudness: false });
    expect(r.analysis).toBe(a);
    expect(r.params).toEqual({ trimStartSec: 0, trimEndSec: 0, gainDb: 0 });
  });
});
