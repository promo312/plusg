// One-sheet: a pure HTML builder and a pure PDF layout from the same normalized input (R3.4, R-UI-3, R-UI-4, R-UI-8).
import { buildPdf, textWidth, wrapText, asciiSafe, PAPER, type PaperName, type PdfItem } from "./pdf.ts";
import { formatMeasured } from "./load.ts";
import { formatClock } from "./preview.ts";
import type { TrackScore } from "./score.ts";

export const SHEET_TEXT_LIMIT = 200;
export const NOT_SET = "Not set";

export interface SheetFixes {
  applied: boolean;
  trim?: boolean;
  loudness?: boolean;
  /** Total score before any fix, shown when fixes were applied. */
  scoreBefore?: number;
}

export interface SheetInput {
  title?: string;
  artist?: string;
  writers?: string;
  durationSec: number;
  track: TrackScore;
  fixes: SheetFixes;
  rubricVersion: string;
  /** Calendar date, YYYY-MM-DD. */
  date: string;
}

export interface NormCategory {
  name: string;
  /** For example "12.5 / 25, weight 25". */
  mark: string;
  reason: string;
  measured: string[];
}

export interface NormSheet {
  title: string;
  artist: string;
  writers: string;
  duration: string;
  total: string;
  fixes: string;
  rubric: string;
  date: string;
  categories: NormCategory[];
}

/** Collapse whitespace and control characters, trim, clamp to `SHEET_TEXT_LIMIT` characters. */
export function cleanText(s: string | undefined): string {
  const flat = (s ?? "").replace(/[\p{Cc}\s]+/gu, " ").trim();
  const chars = Array.from(flat);
  return chars.length > SHEET_TEXT_LIMIT ? chars.slice(0, SHEET_TEXT_LIMIT).join("").trim() : flat;
}

/** Local calendar date as YYYY-MM-DD. */
export function isoDate(d: Date): string {
  const p = (v: number) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const markText = (v: number) => String(Math.round(v * 10) / 10);

export function normalizeSheet(input: SheetInput): NormSheet {
  const f = input.fixes;
  const parts = [f.trim ? "silence trim" : "", f.loudness ? "loudness gain" : ""].filter(Boolean);
  const fixes = f.applied
    ? `Yes${parts.length ? ` (${parts.join(", ")})` : ""}.${typeof f.scoreBefore === "number" && Number.isFinite(f.scoreBefore) ? ` Score before fixes: ${Math.round(f.scoreBefore)} / 100.` : ""}`
    : "No";
  const dur = Number.isFinite(input.durationSec) ? Math.max(0, input.durationSec) : 0;
  return {
    title: cleanText(input.title) || NOT_SET,
    artist: cleanText(input.artist) || NOT_SET,
    writers: cleanText(input.writers) || NOT_SET,
    duration: `${formatClock(dur)} (${dur.toFixed(1)} s)`,
    total: `${input.track.total} / 100`,
    fixes,
    rubric: cleanText(input.rubricVersion),
    date: cleanText(input.date),
    categories: input.track.categories.map((c) => ({
      name: c.name,
      mark: `${markText(c.mark)} / ${c.weight}, weight ${c.weight}`,
      reason: cleanText(c.reason),
      measured: c.measured.map((m) => `${cleanText(m.name)}: ${formatMeasured(m.value, m.unit)}`),
    })),
  };
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const CSS = `
body{margin:0;background:#fff;color:#1b1d22;font:16px/1.45 Helvetica,Arial,sans-serif}
main{max-width:46rem;margin:0 auto;padding:2rem 1.25rem}
h1{font-size:1.9rem;margin:0 0 .25rem;overflow-wrap:anywhere}
.kicker{margin:0;color:#5b5f68;font-size:.85rem;letter-spacing:.04em}
.total{font-size:3rem;font-weight:700;margin:1rem 0 .25rem}
dl.facts{display:grid;grid-template-columns:max-content 1fr;gap:.2rem 1rem;margin:1rem 0}
dl.facts dt{color:#5b5f68}dl.facts dd{margin:0;overflow-wrap:anywhere}
ul{list-style:none;padding:0;margin:0}
li.cat{border-top:1px solid #c9ccd2;padding:.7rem 0}
.head{display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap}
.head h2{font-size:1.05rem;margin:0}.mark{font-weight:700}
.reason{margin:.2rem 0 .3rem;overflow-wrap:anywhere}
.measured{color:#3d414a;font-size:.9rem}
@media print{main{padding:0}}
@page{margin:14mm}
`;

/** Self-contained HTML one-sheet: inline CSS, no scripts, no network. */
export function buildSheetHtml(input: SheetInput): string {
  const s = normalizeSheet(input);
  const cats = s.categories
    .map(
      (c) =>
        `<li class="cat"><div class="head"><h2>${esc(c.name)}</h2><span class="mark">${esc(c.mark)}</span></div>` +
        `<p class="reason">${esc(c.reason)}</p>` +
        `<ul class="measured">${c.measured.map((m) => `<li>${esc(m)}</li>`).join("")}</ul></li>`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(s.title)} - release one-sheet</title>
<style>${CSS}</style>
</head>
<body>
<main>
<p class="kicker">PlusG release one-sheet</p>
<h1>${esc(s.title)}</h1>
<p class="total" aria-label="Total score">${esc(s.total)}</p>
<dl class="facts">
<dt>Artist</dt><dd>${esc(s.artist)}</dd>
<dt>Writers</dt><dd>${esc(s.writers)}</dd>
<dt>Duration</dt><dd>${esc(s.duration)}</dd>
<dt>Fixes applied</dt><dd>${esc(s.fixes)}</dd>
<dt>Rubric version</dt><dd>${esc(s.rubric)}</dd>
<dt>Date</dt><dd>${esc(s.date)}</dd>
</dl>
<ul>
${cats}
</ul>
</main>
</body>
</html>
`;
}

interface Row {
  text: string;
  size: number;
  gray: number;
  indent: number;
  before: number;
  right?: string;
  rule?: boolean;
}

function rows(s: NormSheet): Row[] {
  const r: Row[] = [];
  const add = (text: string, size: number, o: Partial<Row> = {}) => r.push({ text, size, gray: 0, indent: 0, before: 0, ...o });
  add("PlusG release one-sheet", 9, { gray: 0.4 });
  add(s.title, 18, { before: 8 });
  add(`Total score: ${s.total}`, 14, { before: 8 });
  add(`Artist: ${s.artist}`, 10, { before: 6 });
  add(`Writers: ${s.writers}`, 10);
  add(`Duration: ${s.duration}`, 10);
  add(`Fixes applied: ${s.fixes}`, 10);
  add(`Rubric version: ${s.rubric}`, 10);
  add(`Date: ${s.date}`, 10);
  for (const c of s.categories) {
    r.push({ text: "", size: 0, gray: 0, indent: 0, before: 4, rule: true });
    add(c.name, 11, { before: 6, right: c.mark });
    add(c.reason, 10, { before: 2 });
    for (const m of c.measured) add(m, 9, { indent: 12, gray: 0.25 });
  }
  return r;
}

const MARGIN = 48;

/** One-page PDF one-sheet. Text is mapped to ASCII. The layout shrinks (down to 70%) before it would overflow. */
export function buildSheetPdf(input: SheetInput, page: PaperName = "A4"): Uint8Array {
  const s = normalizeSheet(input);
  const { width, height } = PAPER[page];
  const maxW = width - 2 * MARGIN;
  const all = rows(s);
  let items: PdfItem[] = [];
  for (let f = 1; f >= 0.7 - 1e-9; f -= 0.05) {
    items = [];
    let y = height - MARGIN;
    let fits = true;
    for (const row of all) {
      if (row.rule) {
        y -= row.before * f;
        items.push({ kind: "rule", x1: MARGIN, y1: y, x2: width - MARGIN, y2: y });
        continue;
      }
      const size = row.size * f;
      const text = asciiSafe(row.text);
      const right = row.right ? asciiSafe(row.right) : undefined;
      const rightW = right ? textWidth(right, size) + 12 : 0;
      const lines = wrapText(text, size, maxW - row.indent - rightW);
      y -= row.before * f;
      for (const [i, line] of lines.entries()) {
        y -= size * 1.25;
        if (y < MARGIN) fits = false;
        if (y < MARGIN - size) break; // drop what cannot be placed at all
        items.push({ kind: "text", x: MARGIN + row.indent, y, size, text: line, gray: row.gray });
        if (i === 0 && right) items.push({ kind: "text", x: width - MARGIN - textWidth(right, size), y, size, text: right, gray: row.gray });
      }
    }
    if (fits) break;
  }
  return buildPdf({ page, items });
}

/** File name for a one-sheet beside the track's other files. */
export function sheetFileName(base: string, ext: "html" | "pdf"): string {
  return `${base}.onesheet.${ext}`;
}
