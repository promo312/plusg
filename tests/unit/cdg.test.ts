import { describe, expect, it } from "vitest";
import {
  PACKET_SIZE, PRESETS, CdgDecoder, SCREEN_H, SCREEN_W, borderPreset, colorTablePackets, decodeTo, encodeCdg, glyphRows, layoutLines,
  memoryPreset, packColor, packet, tileBlock, unpackColor, INSTR_TILE_XOR, presetByName,
} from "../../src/shared/cdg/index";

describe("palette packing (R-CDG-3)", () => {
  it("packs 0xRGB as 00RRRRGG 00GGBBBB", () => {
    expect(packColor(0xf00)).toEqual([0x3c, 0x00]);
    expect(packColor(0x0f0)).toEqual([0x03, 0x30]);
    expect(packColor(0x00f)).toEqual([0x00, 0x0f]);
    expect(packColor(0xa5c)).toEqual([0x29, 0x1c]);
  });
  it("round-trips all 4096 colours", () => {
    for (let c = 0; c < 4096; c++) expect(unpackColor(...packColor(c))).toBe(c);
  });
  it("has at least two presets with 16 colours", () => {
    expect(PRESETS.length).toBeGreaterThanOrEqual(2);
    for (const p of PRESETS) expect(p.colors).toHaveLength(16);
    expect(presetByName("paper").name).toBe("Paper");
    expect(presetByName("nope").name).toBe("Night");
  });
});

describe("packets (R-CDG-1, R-CDG-4)", () => {
  it("graphics packets are 24 bytes with command 0x09 and zero parity", () => {
    const p = tileBlock(7, 20, 0, 1, [63, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    expect(p).toHaveLength(PACKET_SIZE);
    expect([p[0], p[1], p[2], p[3]]).toEqual([0x09, 6, 0, 0]);
    expect([...p.slice(4, 8)]).toEqual([0, 1, 7, 20]);
    expect([...p.slice(20)]).toEqual([0, 0, 0, 0]);
  });
  it("load colour table low and high carry 8 colours each", () => {
    const [lo, hi] = colorTablePackets(PRESETS[0]!.colors);
    expect(lo[1]).toBe(30);
    expect(hi[1]).toBe(31);
    const d = new CdgDecoder();
    const s = new Uint8Array(48);
    s.set(lo, 0); s.set(hi, 24);
    d.seekPacket(s, 2);
    expect([...d.palette]).toEqual([...PRESETS[0]!.colors]);
  });
  it("memory preset fills the screen and border preset sets the border", () => {
    const s = new Uint8Array(48);
    s.set(memoryPreset(5), 0); s.set(borderPreset(9), 24);
    const d = decodeTo(s, 2);
    expect(d.pixels.every((v) => v === 5)).toBe(true);
    expect(d.border).toBe(9);
  });
  it("padding packets change nothing", () => {
    const d = decodeTo(new Uint8Array(24 * 3), 3);
    expect(d.pixels.every((v) => v === 0)).toBe(true);
  });
});

describe("tile blocks", () => {
  const rows = [0b100001, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0b111111];
  it("normal: set bits take colour1, clear bits colour0, at tile row/col", () => {
    const s = new Uint8Array(48);
    s.set(memoryPreset(2), 0); s.set(tileBlock(3, 4, 7, 9, rows), 24);
    const d = decodeTo(s, 2);
    const at = (x: number, y: number) => d.pixels[(3 * 12 + y) * SCREEN_W + 4 * 6 + x];
    expect([at(0, 0), at(1, 0), at(5, 0), at(2, 5), at(0, 11), at(5, 11)]).toEqual([9, 7, 9, 7, 9, 9]);
    expect(d.pixels[0]).toBe(2);
  });
  it("XOR flips pixels, twice restores", () => {
    const s = new Uint8Array(72);
    s.set(tileBlock(0, 0, 0, 3, rows), 0);
    s.set(packet(INSTR_TILE_XOR, [0, 5, 0, 0, ...rows]), 24);
    s.set(packet(INSTR_TILE_XOR, [0, 5, 0, 0, ...rows]), 48);
    expect(decodeTo(s, 2).pixels[0]).toBe(3 ^ 5);
    expect(decodeTo(s, 3).pixels[0]).toBe(3);
  });
  it("ignores tiles outside the 50 x 18 grid", () => {
    const s = tileBlock(18, 0, 0, 1, rows);
    expect(decodeTo(s, 1).pixels.every((v) => v === 0)).toBe(true);
  });
});

describe("encoder", () => {
  it("stream length is ceil(duration * 300) packets", () => {
    expect(encodeCdg([], 1).length).toBe(300 * 24);
    expect(encodeCdg([], 0.0034).length).toBe(2 * 24);
    expect(encodeCdg([], 0).length).toBe(0);
  });
  it("wraps to at most 2 rows and truncates with an ellipsis", () => {
    expect(layoutLines("short")).toEqual(["short"]);
    const two = layoutLines("word ".repeat(15));
    expect(two).toHaveLength(2);
    expect(two.every((l) => l.length <= 48)).toBe(true);
    const long = layoutLines("abcdefghij ".repeat(20));
    expect(long).toHaveLength(2);
    expect(long[1]!.endsWith("...")).toBe(true);
    expect(layoutLines("x".repeat(200))[0]).toHaveLength(48);
    expect(layoutLines("   ")).toEqual([]);
  });
  it("unknown characters draw a box, space is blank, quotes fold", () => {
    expect(glyphRows("\u4e2d")).not.toEqual(glyphRows(" "));
    expect(glyphRows(" ").every((v) => v === 0)).toBe(true);
    expect(glyphRows("\u2019")).toEqual(glyphRows("'"));
    expect(glyphRows("A")).not.toEqual(glyphRows("a"));
  });
  it("uses preset colours in the palette", () => {
    const d = decodeTo(encodeCdg([], 1, { preset: PRESETS[1]! }), 4);
    expect([...d.palette]).toEqual([...PRESETS[1]!.colors]);
    expect(d.pixels.length).toBe(SCREEN_W * SCREEN_H);
  });
  it("a cue too close to the previous one finishes late, never earlier than the previous block", () => {
    const s = encodeCdg([{ time: 1, text: "First line here" }, { time: 1.05, text: "Second line there now" }], 3);
    const early = decodeTo(s, Math.round(1.05 * 300));
    const late = decodeTo(s, Math.round(1.5 * 300));
    expect(early.pixels.some((v) => v === 1)).toBe(true);
    expect(late.pixels.some((v) => v === 1)).toBe(true);
  });
});
