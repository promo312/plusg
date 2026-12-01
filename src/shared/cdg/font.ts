// Original 5 x 7 bitmap font drawn for this project, placed in a 6 x 12 CD+G tile (one character per tile).
// Column 5 of each tile is the gap. Glyph rows are 5-bit values, bit 4 is the leftmost pixel.
// Rows 0-1 of the tile are blank. Capitals sit on rows 2-8 (baseline row 8). Descenders reach rows 9-10.

export const TILE_W = 6;
export const TILE_H = 12;

/** [character, top tile row, space-separated hex rows]. */
const SPEC: readonly (readonly [string, number, string])[] = [
  ["A", 2, "0E 11 11 1F 11 11 11"], ["B", 2, "1E 11 11 1E 11 11 1E"], ["C", 2, "0E 11 10 10 10 11 0E"],
  ["D", 2, "1E 11 11 11 11 11 1E"], ["E", 2, "1F 10 10 1E 10 10 1F"], ["F", 2, "1F 10 10 1E 10 10 10"],
  ["G", 2, "0E 11 10 17 11 11 0F"], ["H", 2, "11 11 11 1F 11 11 11"], ["I", 2, "0E 04 04 04 04 04 0E"],
  ["J", 2, "07 02 02 02 02 12 0C"], ["K", 2, "11 12 14 18 14 12 11"], ["L", 2, "10 10 10 10 10 10 1F"],
  ["M", 2, "11 1B 15 15 11 11 11"], ["N", 2, "11 11 19 15 13 11 11"], ["O", 2, "0E 11 11 11 11 11 0E"],
  ["P", 2, "1E 11 11 1E 10 10 10"], ["Q", 2, "0E 11 11 11 15 12 0D"], ["R", 2, "1E 11 11 1E 14 12 11"],
  ["S", 2, "0F 10 10 0E 01 01 1E"], ["T", 2, "1F 04 04 04 04 04 04"], ["U", 2, "11 11 11 11 11 11 0E"],
  ["V", 2, "11 11 11 11 11 0A 04"], ["W", 2, "11 11 11 15 15 15 0A"], ["X", 2, "11 11 0A 04 0A 11 11"],
  ["Y", 2, "11 11 0A 04 04 04 04"], ["Z", 2, "1F 01 02 04 08 10 1F"],
  ["0", 2, "0E 11 13 15 19 11 0E"], ["1", 2, "04 0C 04 04 04 04 0E"], ["2", 2, "0E 11 01 02 04 08 1F"],
  ["3", 2, "1F 02 04 02 01 11 0E"], ["4", 2, "02 06 0A 12 1F 02 02"], ["5", 2, "1F 10 1E 01 01 11 0E"],
  ["6", 2, "06 08 10 1E 11 11 0E"], ["7", 2, "1F 01 02 04 08 08 08"], ["8", 2, "0E 11 11 0E 11 11 0E"],
  ["9", 2, "0E 11 11 0F 01 02 0C"],
  ["a", 4, "0E 01 0F 11 0F"], ["b", 2, "10 10 16 19 11 11 1E"], ["c", 4, "0E 11 10 11 0E"],
  ["d", 2, "01 01 0D 13 11 11 0F"], ["e", 4, "0E 11 1F 10 0E"], ["f", 2, "06 09 08 1C 08 08 08"],
  ["g", 4, "0F 11 11 11 0F 01 0E"], ["h", 2, "10 10 16 19 11 11 11"], ["i", 2, "04 00 0C 04 04 04 0E"],
  ["j", 2, "02 00 06 02 02 02 02 12 0C"], ["k", 2, "10 10 12 14 18 14 12"], ["l", 2, "0C 04 04 04 04 04 0E"],
  ["m", 4, "1A 15 15 15 15"], ["n", 4, "16 19 11 11 11"], ["o", 4, "0E 11 11 11 0E"],
  ["p", 4, "1E 11 11 11 1E 10 10"], ["q", 4, "0F 11 11 11 0F 01 01"], ["r", 4, "16 19 10 10 10"],
  ["s", 4, "0F 10 0E 01 1E"], ["t", 2, "08 08 1C 08 08 09 06"], ["u", 4, "11 11 11 13 0D"],
  ["v", 4, "11 11 11 0A 04"], ["w", 4, "11 11 15 15 0A"], ["x", 4, "11 0A 04 0A 11"],
  ["y", 4, "11 11 11 11 0F 01 0E"], ["z", 4, "1F 02 04 08 1F"],
  [".", 8, "04"], [",", 8, "04 08"], ["!", 2, "04 04 04 04 04 00 04"], ["?", 2, "0E 11 01 02 04 00 04"],
  ["'", 2, "04 04 08"], ['"', 2, "0A 0A"], ["-", 5, "0E"], [":", 2, "00 04 04 00 04 04 00"],
  [";", 2, "00 04 04 00 04 04 08"], ["(", 2, "02 04 08 08 08 04 02"], [")", 2, "08 04 02 02 02 04 08"],
  ["/", 2, "01 01 02 04 08 10 10"], ["&", 2, "0C 12 14 08 15 12 0D"], ["+", 2, "00 04 04 1F 04 04 00"],
  ["=", 2, "00 00 1F 00 1F 00 00"], ["*", 2, "00 15 0E 1F 0E 15 00"], ["#", 2, "0A 0A 1F 0A 1F 0A 0A"],
  ["%", 2, "18 19 02 04 08 13 03"], ["$", 2, "04 0F 14 0E 05 1E 04"], ["@", 2, "0E 11 17 15 17 10 0E"],
  ["_", 9, "1F"], ["<", 2, "02 04 08 10 08 04 02"], [">", 2, "08 04 02 01 02 04 08"],
  ["[", 2, "0E 08 08 08 08 08 0E"], ["]", 2, "0E 02 02 02 02 02 0E"], ["\\", 2, "10 10 08 04 02 01 01"],
  ["|", 2, "04 04 04 04 04 04 04"], ["~", 2, "00 00 08 15 02 00 00"], ["^", 2, "04 0A 11"],
  ["`", 2, "08 04 02"], ["{", 2, "02 04 04 08 04 04 02"], ["}", 2, "08 04 04 02 04 04 08"],
];

const BOX = "1F 11 11 11 11 11 1F";

function build(top: number, hex: string): number[] {
  const rows = new Array<number>(TILE_H).fill(0);
  hex.split(" ").forEach((h, i) => {
    // Shift 5 glyph columns into tile bits 5..1 (bit 5 = leftmost pixel; bit 0 is the gap).
    if (top + i < TILE_H) rows[top + i] = (parseInt(h, 16) & 0x1f) << 1;
  });
  return rows;
}

const GLYPHS = new Map<string, readonly number[]>(SPEC.map(([c, top, hex]) => [c, build(top, hex)]));
const UNKNOWN = build(2, BOX);
const BLANK: readonly number[] = new Array<number>(TILE_H).fill(0);

const FOLD: Record<string, string> = { "\u2018": "'", "\u2019": "'", "\u201C": '"', "\u201D": '"', "\u2013": "-", "\u2014": "-", "\u00A0": " ", "\t": " " };

/** Fold typographic punctuation to ASCII (keeps one character per tile). */
export function foldChar(ch: string): string {
  return FOLD[ch] ?? ch;
}

/** 12 tile rows, each 6 bits (bit 5 = leftmost pixel). Space is blank. Unknown characters draw a box. */
export function glyphRows(ch: string): readonly number[] {
  const c = foldChar(ch);
  if (c === " ") return BLANK;
  return GLYPHS.get(c) ?? UNKNOWN;
}
