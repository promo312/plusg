// CD+G packet format constants (R-CDG-1 to R-CDG-3).
export const PACKET_SIZE = 24;
export const PACKETS_PER_SEC = 300;
export const BYTES_PER_SEC = PACKET_SIZE * PACKETS_PER_SEC;

export const SCREEN_W = 300;
export const SCREEN_H = 216;
export const TILE_COLS = 50;
export const TILE_ROWS = 18;
/** Visible area 288 x 192 = tile columns 1..48 and tile rows 1..16. */
export const VISIBLE_COLS = 48;
export const VISIBLE_ROWS = 16;

export const CMD_GRAPHICS = 0x09;
export const CMD_MASK = 0x3f;
export const CMD_PADDING = 0x00;

export const INSTR_MEMORY_PRESET = 1;
export const INSTR_BORDER_PRESET = 2;
export const INSTR_TILE_NORMAL = 6;
export const INSTR_CLUT_LOW = 30;
export const INSTR_CLUT_HIGH = 31;
export const INSTR_TILE_XOR = 38;

/** Packet index that a time maps to. Packets with a lower index have been applied at that time. */
export function packetAtTime(timeSec: number): number {
  return Number.isFinite(timeSec) && timeSec > 0 ? Math.round(timeSec * PACKETS_PER_SEC) : 0;
}

export function streamPackets(totalSec: number): number {
  return Number.isFinite(totalSec) && totalSec > 0 ? Math.ceil(totalSec * PACKETS_PER_SEC) : 0;
}
