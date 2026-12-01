// P4 derives from R2.2, P6 from R2.6 (and R2.3).
import { describe, it } from "vitest";
import fc from "fast-check";
import { analyze } from "../../src/shared/audio/analyze";
import { applyGain, applyTrim, audibleRange, computeGain, runFixes } from "../../src/shared/audio/fix";
import { TRUE_PEAK_CEILING_DBTP } from "../../src/shared/rubric";

const SR = 8000;
const channels = fc
  .record({
    n: fc.integer({ min: 50, max: 1500 }),
    nch: fc.constantFrom(1, 2),
    amp: fc.double({ min: 0.0005, max: 2, noNaN: true }),
    lead: fc.integer({ min: 0, max: 40 }),
    tail: fc.integer({ min: 0, max: 40 }),
    seed: fc.array(fc.double({ min: -1, max: 1, noNaN: true }), { minLength: 8, maxLength: 8 }),
  })
  .map(({ n, nch, amp, lead, tail, seed }) =>
    Array.from({ length: nch }, (_, c) => {
      const x = new Float32Array(n + lead + tail);
      for (let i = 0; i < n; i++) x[lead + i] = amp * (seed[(i + c) % 8] as number);
      return x;
    }),
  );

describe("P4: silence trim never cuts into audio (R2.2)", () => {
  it("keeps every audible sample for any requested trim", () => {
    fc.assert(
      fc.property(channels, fc.double({ min: -1, max: 1, noNaN: true }), fc.double({ min: -1, max: 1, noNaN: true }), (ch, s, e) => {
        const before = audibleRange(ch);
        const out = applyTrim(ch, SR, s, e);
        const after = audibleRange(out);
        if (!before) return after === null && out[0]!.length === ch[0]!.length;
        if (!after) return false;
        // Same span of audible samples, same values, same count of samples between them.
        const off = before.first - after.first;
        return after.last - after.first === before.last - before.first && off >= 0 && out[0]![after.first] === ch[0]![before.first];
      }),
      { numRuns: 200 },
    );
  });
});

describe("P6: true peak at or under the ceiling after a loudness fix (R2.6)", () => {
  it("holds for the gain from computeGain on any audio", () => {
    fc.assert(
      fc.property(channels, (ch) => {
        const a = analyze(ch, SR);
        const out = applyGain(ch, computeGain(a).gainDb);
        const tp = analyze(out, SR).truePeakDbtp;
        return tp === -Infinity || tp <= TRUE_PEAK_CEILING_DBTP;
      }),
      { numRuns: 100 },
    );
  });
  it("holds for runFixes with both fixes selected", () => {
    fc.assert(
      fc.property(channels, (ch) => {
        const r = runFixes(ch, SR, analyze(ch, SR), { trim: true, loudness: true });
        return r.analysis.truePeakDbtp <= TRUE_PEAK_CEILING_DBTP || r.analysis.truePeakDbtp === -Infinity;
      }),
      { numRuns: 100 },
    );
  });
});
