// Small pure PDF 1.4 writer: one page, Helvetica, text and rules. No I/O, no dependency.

export type PaperName = "A4" | "Letter";
export const PAPER: Record<PaperName, { width: number; height: number }> = {
  A4: { width: 595, height: 842 },
  Letter: { width: 612, height: 792 },
};

export type PdfItem =
  | { kind: "text"; x: number; y: number; size: number; text: string; gray?: number }
  | { kind: "rule"; x1: number; y1: number; x2: number; y2: number; width?: number };

export interface PdfPage {
  page: PaperName;
  items: readonly PdfItem[];
}

const MAP: Record<string, string> = {
  "\u2018": "'", "\u2019": "'", "\u201A": "'", "\u201C": '"', "\u201D": '"', "\u201E": '"',
  "\u2013": "-", "\u2014": "-", "\u2212": "-", "\u2026": "...", "\u00A0": " ", "\u00D7": "x",
  "\u00DF": "ss", "\u00E6": "ae", "\u00C6": "AE", "\u00F8": "o", "\u00D8": "O", "\u0153": "oe", "\u0152": "OE",
  "\u0131": "i", "\u0142": "l", "\u0141": "L", "\u00F0": "d", "\u00D0": "D", "\u00FE": "th", "\u00DE": "Th",
};

/** Map text to printable ASCII (0x20 to 0x7E). Accents are stripped, known punctuation is mapped, the rest becomes "?". */
export function asciiSafe(text: string): string {
  let out = "";
  for (const ch of text) {
    const mapped = MAP[ch];
    if (mapped !== undefined) {
      out += mapped;
      continue;
    }
    const code = ch.codePointAt(0)!;
    if (code >= 0x20 && code <= 0x7e) out += ch;
    else if (code === 0x09 || code === 0x0a || code === 0x0d) out += " ";
    else {
      const base = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      out += /^[\x20-\x7e]+$/.test(base) ? base : "?";
    }
  }
  return out;
}

/** Escape a string for a PDF literal string. Input must already be ASCII. */
export function pdfEscape(text: string): string {
  return text.replace(/[\\()]/g, (c) => `\\${c}`);
}

// Helvetica advance widths (AFM, 1000 units per em) for ASCII 32 to 126.
const W = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

/** Width in points of ASCII text set in Helvetica at `size`. */
export function textWidth(text: string, size: number): number {
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    units += c >= 32 && c <= 126 ? W[c - 32]! : 556;
  }
  return (units * size) / 1000;
}

/** Greedy word wrap to `maxWidth` points. Words wider than a line are split. Never returns an empty array. */
export function wrapText(text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  const push = () => {
    lines.push(line);
    line = "";
  };
  for (const word of text.split(" ").filter(Boolean)) {
    let w = word;
    while (textWidth(w, size) > maxWidth) {
      let n = w.length - 1;
      while (n > 1 && textWidth(w.slice(0, n), size) > maxWidth) n--;
      if (line) push();
      line = w.slice(0, n);
      push();
      w = w.slice(n);
    }
    const test = line ? `${line} ${w}` : w;
    if (line && textWidth(test, size) > maxWidth) {
      push();
      line = w;
    } else line = test;
  }
  if (line || lines.length === 0) push();
  return lines;
}

const n = (v: number) => (Math.round(v * 100) / 100).toString();

function contentStream(items: readonly PdfItem[]): string {
  const ops: string[] = [];
  for (const it of items) {
    if (it.kind === "text") {
      ops.push(`BT /F1 ${n(it.size)} Tf ${n(it.gray ?? 0)} g ${n(it.x)} ${n(it.y)} Td (${pdfEscape(asciiSafe(it.text))}) Tj ET`);
    } else {
      ops.push(`${n(it.width ?? 0.5)} w 0.6 G ${n(it.x1)} ${n(it.y1)} m ${n(it.x2)} ${n(it.y2)} l S`);
    }
  }
  return ops.join("\n");
}

/** Build a one-page PDF 1.4 file. */
export function buildPdf({ page, items }: PdfPage): Uint8Array {
  const { width, height } = PAPER[page];
  const content = contentStream(items);
  const bodies = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  // The comment after the header holds four bytes above 0x7F so tools treat the file as binary.
  let out = "%PDF-1.4\n%\u00E2\u00E3\u00CF\u00D3\n";
  const offsets: number[] = [];
  bodies.forEach((b, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${b}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${bodies.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${bodies.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}
