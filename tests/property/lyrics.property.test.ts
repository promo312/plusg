// P3 (R2.7, R-LYR-3): after any sequence of taps, nudges, imports and shifts, cues are non-negative, monotonic and within duration.
import { describe, it } from "vitest";
import fc from "fast-check";
import { importStamped, nudge, parseLyrics, recordTap, resetTiming, shiftCues, type Cue } from "../../src/shared/lyrics";

const t = fc.oneof(fc.double({ min: -50, max: 500, noNaN: true }), fc.constantFrom(NaN, Infinity, -Infinity, 0));
type Op = { k: "tap"; t: number } | { k: "nudge"; i: number; d: number } | { k: "import"; text: string } | { k: "shift"; s: number; nd: number } | { k: "reset" };
const op: fc.Arbitrary<Op> = fc.oneof(
  t.map((x) => ({ k: "tap" as const, t: x })),
  fc.record({ k: fc.constant("nudge" as const), i: fc.integer({ min: -2, max: 30 }), d: fc.constantFrom(0.05, -0.05, 1, -1, 1e6, -1e6) }),
  fc.array(fc.tuple(fc.integer({ min: 0, max: 200 }), fc.integer({ min: 0, max: 99 }), fc.string()), { maxLength: 10 })
    .map((a) => ({ k: "import" as const, text: a.map(([m, s, x]) => `[${m}:${String(s).padStart(2, "0")}.50] ${x}`).join("\n") })),
  fc.record({ k: fc.constant("shift" as const), s: t, nd: fc.double({ min: 0, max: 300, noNaN: true }) }),
  fc.constant({ k: "reset" as const }),
);

describe("P3 cue invariants (R2.7)", () => {
  it("hold after any operation sequence", () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 300, noNaN: true }), fc.array(fc.string(), { maxLength: 12 }), fc.array(op, { maxLength: 40 }), (dur0, lines, ops) => {
        let dur = dur0;
        let cues: Cue[] = parseLyrics(lines.join("\n"));
        for (const o of ops) {
          if (o.k === "tap") cues = recordTap(cues, o.t, dur);
          else if (o.k === "nudge") cues = nudge(cues, o.i, o.d, dur);
          else if (o.k === "import") cues = importStamped(o.text, dur);
          else if (o.k === "reset") cues = resetTiming(cues);
          else { dur = o.nd; cues = shiftCues(cues, o.s, dur); }
          let prev = 0;
          for (const c of cues) {
            if (c.time === null) continue;
            if (!Number.isFinite(c.time) || c.time < 0 || c.time < prev || c.time > dur) return false;
            prev = c.time;
          }
        }
        return true;
      }),
    );
  });
});
