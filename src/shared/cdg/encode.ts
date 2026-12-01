// CD+G encoder: cues + duration -> packet stream (R3.1, R-CDG-1 to R-CDG-5).
//
// Header: colour table (2), Memory Preset, then Border Preset. Memory Preset fills the whole 300 x 216 frame in libavcodec, so the
// border colour must come after it.
//
// Layout: the current line is centred on tile rows 6-7 (one row: row 7), the next line is shown dimmer on rows 10-11.
// Text is word-wrapped to 48 columns and limited to 2 rows. Overflow is cut and the last visible row ends in "...".
// A word longer than 48 columns is broken at 48.
//
// Scheduling: packet slot n plays at n / 300 s. A cue at time t has cue packet round(t * 300). Packets with a lower index
// are applied at the cue time, so the encoder places that cue's tile updates in the slots just before it.
// Only tiles that differ from the screen so far are sent (the old line is cleared by blank tiles).
// Crowded cues: if the updates do not fit between the previous cue's updates and this cue, the next-line preview is dropped.
// If the current line still does not fit, its tiles are sent right after the previous updates and finish AFTER the cue time
// (late by the missing packets, 3.3 ms each). The same applies to a cue in the first 4 packets, which hold the header.
// Packets that would fall beyond the stream length are discarded.
import type { Cue } from "../lyrics.ts";
import {
  CMD_GRAPHICS, INSTR_BORDER_PRESET, INSTR_CLUT_HIGH, INSTR_CLUT_LOW, INSTR_MEMORY_PRESET, INSTR_TILE_NORMAL,
  PACKET_SIZE, TILE_COLS, VISIBLE_COLS, packetAtTime, streamPackets,
} from "./format.ts";
import { glyphRows, foldChar } from "./font.ts";
import { DEFAULT_PRESET, packColor, type CdgPreset } from "./palette.ts";

export const COLOR_BG = 0;
export const COLOR_CURRENT = 1;
export const COLOR_NEXT = 2;
export const COLOR_BORDER = 3;
export const CURRENT_TOP_ROW = 6; // two-row lines; one-row lines use row 7
export const NEXT_TOP_ROW = 10;
export const MAX_LINE_ROWS = 2;

export interface EncodeOptions {
  preset?: CdgPreset;
  /** Show the next line dimmer. Default true. */
  showNext?: boolean;
}

/** Wrap text to at most 2 rows of 48 characters. See the rule at the top of this file. */
export function layoutLines(text: string): string[] {
  const chars = Array.from(text.replace(/\s+/g, " ").trim()).map(foldChar).join("");
  if (!chars) return [];
  const rows: string[] = [];
  let rest = chars;
  while (rest && rows.length < MAX_LINE_ROWS) {
    if (rest.length <= VISIBLE_COLS) { rows.push(rest); rest = ""; break; }
    let cut = rest.lastIndexOf(" ", VISIBLE_COLS);
    if (cut <= 0) cut = VISIBLE_COLS;
    rows.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) {
    const last = (rows[MAX_LINE_ROWS - 1] ?? "").slice(0, VISIBLE_COLS - 3).trimEnd();
    rows[MAX_LINE_ROWS - 1] = last + "...";
  }
  return rows;
}

/** Tile row of the first text row for a line with `rows` rows. */
export function topRowFor(role: "current" | "next", rows: number): number {
  return role === "current" ? (rows >= 2 ? CURRENT_TOP_ROW : CURRENT_TOP_ROW + 1) : NEXT_TOP_ROW;
}

/** Tile (col,row) -> colour index, for the glyph tiles of one line. Blank tiles are omitted. */
export function lineTiles(text: string, role: "current" | "next"): Map<number, { rows: readonly number[]; color: number }> {
  const out = new Map<number, { rows: readonly number[]; color: number }>();
  const lines = layoutLines(text);
  const top = topRowFor(role, lines.length);
  const color = role === "current" ? COLOR_CURRENT : COLOR_NEXT;
  lines.forEach((line, r) => {
    const start = 1 + Math.floor((VISIBLE_COLS - line.length) / 2);
    Array.from(line).forEach((ch, i) => {
      const rows = glyphRows(ch);
      if (rows.some((v) => v !== 0)) out.set((top + r) * TILE_COLS + start + i, { rows, color });
    });
  });
  return out;
}

export function packet(instruction: number, data: readonly number[]): Uint8Array {
  const p = new Uint8Array(PACKET_SIZE);
  p[0] = CMD_GRAPHICS;
  p[1] = instruction & 0x3f;
  data.forEach((v, i) => { if (i < 16) p[4 + i] = v & 0x3f; });
  return p; // parity bytes stay zero
}

export function memoryPreset(color: number): Uint8Array { return packet(INSTR_MEMORY_PRESET, [color & 15, 0]); }
export function borderPreset(color: number): Uint8Array { return packet(INSTR_BORDER_PRESET, [color & 15]); }

export function colorTablePackets(colors: readonly number[]): [Uint8Array, Uint8Array] {
  const mk = (instr: number, off: number) => packet(instr, Array.from({ length: 8 }, (_, i) => packColor(colors[off + i] ?? 0)).flat());
  return [mk(INSTR_CLUT_LOW, 0), mk(INSTR_CLUT_HIGH, 8)];
}

/** Normal tile block. `pixels` are 12 rows of 6 bits. Bit set = colour1, clear = colour0. */
export function tileBlock(row: number, col: number, color0: number, color1: number, pixels: readonly number[]): Uint8Array {
  return packet(INSTR_TILE_NORMAL, [color0 & 15, color1 & 15, row & 31, col & 63, ...pixels.slice(0, 12)]);
}

type Tile = { rows: readonly number[]; color: number };
const BLANK_TILE_ROWS = new Array<number>(12).fill(0);

function diffPackets(shown: Map<number, Tile>, wanted: Map<number, Tile>): Uint8Array[] {
  const clears: Uint8Array[] = [];
  const draws: Uint8Array[] = [];
  for (const k of shown.keys()) {
    if (!wanted.has(k)) clears.push(tileBlock(Math.floor(k / TILE_COLS), k % TILE_COLS, COLOR_BG, COLOR_BG, BLANK_TILE_ROWS));
  }
  for (const [k, t] of wanted) {
    const s = shown.get(k);
    if (!s || s.color !== t.color || s.rows.some((v, i) => v !== t.rows[i])) {
      draws.push(tileBlock(Math.floor(k / TILE_COLS), k % TILE_COLS, COLOR_BG, t.color, t.rows));
    }
  }
  return [...clears, ...draws];
}

export function encodeCdg(cues: readonly Cue[], duration: number, opts: EncodeOptions = {}): Uint8Array {
  const total = streamPackets(duration);
  const out = new Uint8Array(total * PACKET_SIZE); // zero = padding packets
  const preset = opts.preset ?? DEFAULT_PRESET;
  const showNext = opts.showNext ?? true;
  const put = (slot: number, p: Uint8Array) => { if (slot >= 0 && slot < total) out.set(p, slot * PACKET_SIZE); };

  const header = [...colorTablePackets(preset.colors), memoryPreset(COLOR_BG), borderPreset(COLOR_BORDER)];
  header.forEach((p, i) => put(i, p));
  let free = header.length; // first slot not yet used

  const timed = cues.filter((c) => c.time !== null && Number.isFinite(c.time)) as { time: number; text: string }[];
  let shown = new Map<number, Tile>();
  timed.forEach((cue, i) => {
    const cp = packetAtTime(cue.time);
    const base = lineTiles(cue.text, "current");
    const next = showNext ? timed[i + 1] : undefined;
    const withNext = new Map(base);
    if (next) for (const [k, t] of lineTiles(next.text, "next")) if (!withNext.has(k)) withNext.set(k, t);
    const room = cp - free;
    let wanted = withNext;
    let pk = diffPackets(shown, wanted);
    if (pk.length > room && next) { wanted = base; pk = diffPackets(shown, wanted); }
    const start = Math.max(free, cp - pk.length);
    pk.forEach((p, j) => put(start + j, p));
    free = start + pk.length;
    shown = wanted;
  });
  return out;
}
