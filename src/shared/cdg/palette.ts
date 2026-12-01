// 16-colour palettes in the 12-bit CD+G colour format (4 bits each of R, G, B).
// Index roles used by the encoder: 0 background, 1 current line, 2 next line (dimmer), 3 border.

export interface CdgPreset {
  name: string;
  /** 16 colours as 0xRGB. */
  colors: readonly number[];
}

function fill(head: readonly number[], from: number, to: number): number[] {
  const out = [...head];
  for (let i = head.length; i < 16; i++) {
    const t = (i - head.length) / (16 - head.length - 1);
    const lerp = (a: number, b: number) => Math.round(a + (b - a) * t);
    const r = lerp((from >> 8) & 15, (to >> 8) & 15);
    const g = lerp((from >> 4) & 15, (to >> 4) & 15);
    const b = lerp(from & 15, to & 15);
    out.push((r << 8) | (g << 4) | b);
  }
  return out;
}

export const PRESETS: readonly CdgPreset[] = [
  { name: "Night", colors: fill([0x112, 0xffe, 0x77a, 0x224], 0x44a, 0xfd6) },
  { name: "Paper", colors: fill([0xfeb, 0x223, 0x998, 0xca8], 0x8a6, 0xa42) },
];

export const DEFAULT_PRESET = PRESETS[0] as CdgPreset;

export function presetByName(name: string): CdgPreset {
  return PRESETS.find((p) => p.name.toLowerCase() === name.toLowerCase()) ?? DEFAULT_PRESET;
}

/** Pack a 12-bit colour into the two data bytes of a colour table entry: 00RRRRGG, 00GGBBBB. */
export function packColor(rgb12: number): [number, number] {
  const r = (rgb12 >> 8) & 15, g = (rgb12 >> 4) & 15, b = rgb12 & 15;
  return [(r << 2) | (g >> 2), ((g & 3) << 4) | b];
}

export function unpackColor(hi: number, lo: number): number {
  const r = (hi >> 2) & 15;
  const g = ((hi & 3) << 2) | ((lo >> 4) & 3);
  const b = lo & 15;
  return (r << 8) | (g << 4) | b;
}

/** 0xRGB to 8-bit [r, g, b] (each nibble times 17). */
export function rgb12ToRgb8(c: number): [number, number, number] {
  return [((c >> 8) & 15) * 17, ((c >> 4) & 15) * 17, (c & 15) * 17];
}
