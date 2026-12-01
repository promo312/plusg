// Dev oracle: our CD+G decoder against libavcodec "cdgraphics" (ffmpeg) on streams our encoder wrote (R-CDG-4, R-CDG-6, R-CDG-7).
// Skipped when ffmpeg is not on PATH. Compares the whole 300 x 216 frame (border included), pixel for pixel, 0.2 s after each cue.
// ffmpeg emits a frame only for packets that change the picture, so each check cuts the stream at packet N and takes the last frame.
import { describe, expect, it } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decodeTo, encodeCdg, PACKET_SIZE, packetAtTime, SCREEN_H, SCREEN_W } from "../../src/shared/cdg/index.ts";
import { cuesFromInput, type Cue } from "../../src/shared/lyrics.ts";

const hasFfmpeg = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" }).status === 0;
const ROOT = join(__dirname, "../..");
const OUT = join(ROOT, "tmp/cdg-oracle"); // gitignored (tmp/); evidence only
const FRAME = SCREEN_W * SCREEN_H * 3;

const cue = (time: number, text: string): Cue => ({ time, text });
const sampleCues = () => {
  const j = JSON.parse(readFileSync(join(ROOT, "fixtures/sample.cues.json"), "utf8"));
  const o = JSON.parse(readFileSync(join(ROOT, "fixtures/sample.oracle.json"), "utf8")) as { durationSec: number };
  return { cues: cuesFromInput(j, o.durationSec) as Cue[], duration: o.durationSec };
};

const sets: Record<string, () => { cues: Cue[]; duration: number }> = {
  sample: sampleCues,
  short: () => ({ cues: [cue(1, "Hello"), cue(2.5, "Hello again, friend"), cue(4, "Goodbye")], duration: 6 }),
  wrapped: () => ({
    cues: [cue(0.5, "A very long line that must be wrapped onto a second row of the screen"), cue(3, "Short"), cue(5, "Tiles: 123 (a/b) & c? \"q\" 'r'!")],
    duration: 8,
  }),
  dense: () => ({ cues: [cue(0.1, "One"), cue(0.5, "Two"), cue(0.9, "Three three three"), cue(1.3, "Four")], duration: 3 }),
};

describe.skipIf(!hasFfmpeg)("CD+G decoder vs ffmpeg cdgraphics (R-CDG-6, R-CDG-7)", () => {
  for (const [name, make] of Object.entries(sets)) {
    it(`${name}: every cue time + 0.2 s matches pixel for pixel`, () => {
      const { cues, duration } = make();
      const stream = encodeCdg(cues, duration);
      mkdirSync(OUT, { recursive: true });
      const file = join(OUT, `${name}.cdg`);
      const times = cues.filter((c) => c.time !== null).map((c) => (c.time as number) + 0.2);
      times.forEach((t, i) => {
        const n = Math.min(packetAtTime(t), stream.length / PACKET_SIZE);
        writeFileSync(file, stream.subarray(0, n * PACKET_SIZE));
        const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 });
        expect(raw.length).toBeGreaterThanOrEqual(FRAME);
        const ff = raw.subarray(raw.length - FRAME);
        const ours = decodeTo(stream, n).toRgba();
        let bad = 0;
        for (let p = 0; p < SCREEN_W * SCREEN_H; p++) {
          if (ff[p * 3] !== ours[p * 4] || ff[p * 3 + 1] !== ours[p * 4 + 1] || ff[p * 3 + 2] !== ours[p * 4 + 2]) bad++;
        }
        expect(bad, `${name} at ${t.toFixed(1)} s`).toBe(0);
        if (i === 0) {
          execFileSync("ffmpeg", ["-v", "error", "-y", "-i", file, "-fps_mode", "passthrough", "-update", "1", join(OUT, `${name}.png`)]);
        }
      });
      rmSync(file);
    }, 60_000);
  }
});
