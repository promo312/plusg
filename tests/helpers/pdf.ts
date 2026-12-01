// Test-only reader for the PDFs our writer produces.
const latin1 = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join("");

export interface ParsedPdf {
  text: string;
  objects: number;
  startxref: number;
}

/** Check structure and return the decoded text strings. Throws on a structural error. */
export function parsePdf(bytes: Uint8Array): ParsedPdf {
  const s = latin1(bytes);
  if (!s.startsWith("%PDF-1.4\n")) throw new Error("header");
  if (!s.endsWith("%%EOF\n")) throw new Error("eof");
  const sx = /startxref\n(\d+)\n%%EOF\n$/.exec(s);
  if (!sx) throw new Error("startxref");
  const xrefAt = Number(sx[1]);
  if (s.slice(xrefAt, xrefAt + 5) !== "xref\n") throw new Error("xref position");
  const head = /^xref\n0 (\d+)\n/.exec(s.slice(xrefAt));
  if (!head) throw new Error("xref header");
  const count = Number(head[1]);
  const table = s.slice(xrefAt + head[0].length);
  if (!table.startsWith("0000000000 65535 f \n")) throw new Error("free entry");
  for (let i = 1; i < count; i++) {
    const entry = table.slice(i * 20, i * 20 + 20);
    if (!/^\d{10} 00000 n \n$/.test(entry)) throw new Error(`entry ${i}: ${JSON.stringify(entry)}`);
    const off = Number(entry.slice(0, 10));
    if (!s.slice(off).startsWith(`${i} 0 obj\n`)) throw new Error(`offset of object ${i}`);
  }
  if (!new RegExp(`trailer\\n<< /Size ${count} /Root 1 0 R >>\\nstartxref`).test(s)) throw new Error("trailer");
  const stream = /\/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/.exec(s);
  if (!stream) throw new Error("stream");
  if (stream[2]!.length !== Number(stream[1])) throw new Error("stream length");
  const strings = [...stream[2]!.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((m) => m[1]!.replace(/\\([\\()])/g, "$1"));
  return { text: strings.join("\n"), objects: count - 1, startxref: xrefAt };
}
