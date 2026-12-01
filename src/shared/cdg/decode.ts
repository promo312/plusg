// Minimal CD+G interpreter (R3.1, R-CDG-6). Handles Memory Preset, Border Preset, Tile Block normal and XOR,
// Load Color Table low and high. Other instructions are ignored.
import {
  CMD_GRAPHICS, CMD_MASK, INSTR_BORDER_PRESET, INSTR_CLUT_HIGH, INSTR_CLUT_LOW, INSTR_MEMORY_PRESET, INSTR_TILE_NORMAL, INSTR_TILE_XOR,
  PACKET_SIZE, SCREEN_H, SCREEN_W, TILE_COLS, TILE_ROWS, packetAtTime,
} from "./format.ts";
import { rgb12ToRgb8, unpackColor } from "./palette.ts";
import { TILE_H, TILE_W } from "./font.ts";

export class CdgDecoder {
  /** Palette indices, SCREEN_W x SCREEN_H, row-major. */
  readonly pixels = new Uint8Array(SCREEN_W * SCREEN_H);
  /** 16 colours as 0xRGB. */
  readonly palette = new Uint16Array(16);
  border = 0;
  /** Number of packets applied so far. */
  position = 0;

  reset(): void {
    this.pixels.fill(0);
    this.palette.fill(0);
    this.border = 0;
    this.position = 0;
  }

  /** Apply the packet at `offset` in `bytes`. */
  apply(bytes: Uint8Array, offset: number): void {
    if (offset + PACKET_SIZE > bytes.length) return;
    if (((bytes[offset] ?? 0) & CMD_MASK) !== CMD_GRAPHICS) return;
    const instr = (bytes[offset + 1] ?? 0) & CMD_MASK;
    const d = (i: number) => (bytes[offset + 4 + i] ?? 0);
    switch (instr) {
      case INSTR_MEMORY_PRESET: this.pixels.fill(d(0) & 15); break;
      case INSTR_BORDER_PRESET: this.border = d(0) & 15; break;
      case INSTR_CLUT_LOW:
      case INSTR_CLUT_HIGH: {
        const base = instr === INSTR_CLUT_LOW ? 0 : 8;
        for (let i = 0; i < 8; i++) this.palette[base + i] = unpackColor(d(2 * i), d(2 * i + 1));
        break;
      }
      case INSTR_TILE_NORMAL:
      case INSTR_TILE_XOR: {
        const c0 = d(0) & 15, c1 = d(1) & 15, row = d(2) & 31, col = d(3) & 63;
        if (row >= TILE_ROWS || col >= TILE_COLS) break;
        for (let y = 0; y < TILE_H; y++) {
          const bits = d(4 + y) & 0x3f;
          for (let x = 0; x < TILE_W; x++) {
            const c = (bits >> (TILE_W - 1 - x)) & 1 ? c1 : c0;
            const at = (row * TILE_H + y) * SCREEN_W + col * TILE_W + x;
            this.pixels[at] = instr === INSTR_TILE_NORMAL ? c : (this.pixels[at] ?? 0) ^ c;
          }
        }
        break;
      }
      default: break;
    }
  }

  /** Move to the state after `count` packets. Rewinds if `count` is behind the current position. */
  seekPacket(stream: Uint8Array, count: number): this {
    const n = Math.min(Math.max(0, Math.floor(count)), Math.floor(stream.length / PACKET_SIZE));
    if (n < this.position) this.reset();
    for (; this.position < n; this.position++) this.apply(stream, this.position * PACKET_SIZE);
    return this;
  }

  /** State at a time in seconds (packets before round(t * 300) are applied). */
  seekTime(stream: Uint8Array, timeSec: number): this {
    return this.seekPacket(stream, packetAtTime(timeSec));
  }

  /** RGBA for a canvas ImageData, SCREEN_W x SCREEN_H. Pixels in the border ring show the border colour. */
  toRgba(out: Uint8ClampedArray = new Uint8ClampedArray(SCREEN_W * SCREEN_H * 4)): Uint8ClampedArray {
    const lut = Array.from(this.palette, (c) => rgb12ToRgb8(c));
    const b = lut[this.border & 15] ?? [0, 0, 0];
    for (let y = 0; y < SCREEN_H; y++) {
      for (let x = 0; x < SCREEN_W; x++) {
        const inside = x >= TILE_W && x < SCREEN_W - TILE_W && y >= TILE_H && y < SCREEN_H - TILE_H;
        const rgb = inside ? (lut[(this.pixels[y * SCREEN_W + x] ?? 0) & 15] ?? [0, 0, 0]) : b;
        const o = (y * SCREEN_W + x) * 4;
        out[o] = rgb[0]; out[o + 1] = rgb[1]; out[o + 2] = rgb[2]; out[o + 3] = 255;
      }
    }
    return out;
  }
}

/** Decode from the start up to (not including) packet `count`. */
export function decodeTo(stream: Uint8Array, count: number): CdgDecoder {
  return new CdgDecoder().seekPacket(stream, count);
}

export function decodeAtTime(stream: Uint8Array, timeSec: number): CdgDecoder {
  return new CdgDecoder().seekTime(stream, timeSec);
}
