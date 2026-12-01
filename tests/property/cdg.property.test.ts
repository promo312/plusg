// P8 (R-CDG-1, R-CDG-2): every packet is 24 bytes and the stream has 300 packets per second.
// P7 (R3.1, R-CDG-5, R-CDG-7): decoding at a cue time shows that line, drawn from the encoder's glyphs.
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import {
  CMD_GRAPHICS, PACKET_SIZE, SCREEN_H, SCREEN_W, TILE_COLS, PRESETS, CdgDecoder, encodeCdg, lineTiles, packetAtTime,
} from "../../src/shared/cdg/index";
import type { Cue } from "../../src/shared/lyrics";

const text = fc.oneof(fc.string({ maxLength: 120 }), fc.stringMatching(/^[A-Za-z0-9 ,.'!?-]{0,100}$/));

describe("P8 packet stream shape (R-CDG-1, R-CDG-2)", () => {
  it("is 24-byte packets, 300 per second, command 0x09 or 0x00", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 30, noNaN: true }),
        fc.array(fc.record({ time: fc.double({ min: 0, max: 30, noNaN: true }), text }), { maxLength: 30 }),
        fc.constantFrom(...PRESETS),
        (duration, cues0, preset) => {
          const cues = cues0.sort((a, b) => a.time - b.time);
          const s = encodeCdg(cues, duration, { preset });
          expect(s.length).toBe(Math.ceil(duration * 300) * PACKET_SIZE);
          expect(s.length % PACKET_SIZE).toBe(0);
          for (let i = 0; i < s.length; i += PACKET_SIZE) expect([0x00, CMD_GRAPHICS]).toContain(s[i]);
        },
      ),
      { numRuns: 50 },
    );
  });
});

describe("P7 decode shows each line at its cue time (R-CDG-5, R-CDG-7)", () => {
  it("full visible screen equals current line + dimmer next line", () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: 1, max: 2 }), text), { minLength: 1, maxLength: 6 }),
        fc.constantFrom(...PRESETS),
        (gaps, preset) => {
          // Cues at least 1 s apart: room for the largest tile update (about 190 packets) before each cue.
          let t = 1;
          const cues: Cue[] = gaps.map(([g, x]) => ({ time: (t += g), text: x }));
          const duration = t + 2;
          const s = encodeCdg(cues, duration, { preset });
          const d = new CdgDecoder();
          cues.forEach((c, i) => {
            d.seekTime(s, c.time!);
            const want = new Uint8Array(SCREEN_W * SCREEN_H);
            const next = cues[i + 1];
            const cur = lineTiles(c.text, "current");
            const tiles = new Map(next ? lineTiles(next.text, "next") : []);
            for (const [k, v] of cur) tiles.set(k, v);
            for (const [k, tile] of tiles) {
              const row = Math.floor(k / TILE_COLS), col = k % TILE_COLS;
              tile.rows.forEach((bits, y) => {
                for (let x = 0; x < 6; x++) if ((bits >> (5 - x)) & 1) want[(row * 12 + y) * SCREEN_W + col * 6 + x] = tile.color;
              });
            }
            expect(Buffer.compare(d.pixels, want)).toBe(0);
            expect([...d.palette]).toEqual([...preset.colors]);
          });
        },
      ),
      { numRuns: 40 },
    );
  });
  it("a cue lands on its packet index", () => {
    expect(packetAtTime(1.5)).toBe(450);
    expect(packetAtTime(-1)).toBe(0);
  });
});
