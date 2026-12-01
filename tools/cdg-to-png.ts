// Dev only: decode a .cdg at a time and write PNG or PPM (by extension). Scale 3 by default.
// Usage: npm run cdg:png -- fixtures/sample.cdg 2.0 tmp/out.png [scale]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { deflateSync } from "node:zlib";
import { decodeAtTime } from "../src/shared/cdg/decode.ts";
import { SCREEN_H, SCREEN_W } from "../src/shared/cdg/format.ts";

const [file, time, out, scaleArg] = process.argv.slice(2);
if (!file || !time || !out) {
  console.error("usage: cdg-to-png <file.cdg> <seconds> <out.png|out.ppm> [scale]");
  process.exit(1);
}
const scale = Math.max(1, Math.floor(Number(scaleArg ?? 3)) || 1);
const rgba = decodeAtTime(new Uint8Array(readFileSync(file)), Number(time)).toRgba();
const W = SCREEN_W * scale, H = SCREEN_H * scale;
const rgb = Buffer.alloc(W * H * 3);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const s = (Math.floor(y / scale) * SCREEN_W + Math.floor(x / scale)) * 4, d = (y * W + x) * 3;
  rgb[d] = rgba[s]!; rgb[d + 1] = rgba[s + 1]!; rgb[d + 2] = rgba[s + 2]!;
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Buffer) => { let c = 0xffffffff; for (const v of b) c = crcTable[(c ^ v) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, sum]);
};

mkdirSync(dirname(out), { recursive: true });
if (out.endsWith(".ppm")) {
  writeFileSync(out, Buffer.concat([Buffer.from(`P6\n${W} ${H}\n255\n`), rgb]));
} else {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) rgb.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  writeFileSync(out, Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0)),
  ]));
}
console.log(`${out}: ${W}x${H} at ${time}s`);
