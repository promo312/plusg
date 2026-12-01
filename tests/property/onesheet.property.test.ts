// P5 (R3.4): for any sheet input, the HTML and the PDF text contain every required field.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { buildSheetHtml, buildSheetPdf } from "../../src/shared/onesheet";
import { asciiSafe } from "../../src/shared/pdf";
import { formatMeasured } from "../../src/shared/load";
import type { SheetInput } from "../../src/shared/onesheet";
import { parsePdf } from "../helpers/pdf";

const text = (max: number) => fc.oneof(fc.string({ maxLength: max }), fc.string({ unit: "grapheme", maxLength: max }), fc.stringMatching(/^[ -~]{0,40}$/));
const num = fc.oneof(fc.double({ min: -200, max: 1e5, noNaN: true }), fc.constantFrom(null, -Infinity as number));

const category = fc.record({
  id: fc.constantFrom("loudness", "edges", "lyrics", "metadata", "ending" as const),
  name: fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,30}$/),
  weight: fc.integer({ min: 1, max: 40 }),
  mark: fc.double({ min: 0, max: 40, noNaN: true }),
  reason: text(150),
  measured: fc.array(fc.record({ name: fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,20}$/), value: num, unit: fc.constantFrom("LUFS", "dBTP", "s", "samples", "%", "dBFS", "lines", "of 3") }), { maxLength: 4 }),
});

const sheet = fc.record({
  title: fc.option(text(120), { nil: undefined }),
  artist: fc.option(text(120), { nil: undefined }),
  writers: fc.option(text(120), { nil: undefined }),
  durationSec: fc.double({ min: 0, max: 600, noNaN: true }),
  track: fc.record({ total: fc.integer({ min: 0, max: 100 }), categories: fc.array(category, { minLength: 5, maxLength: 5 }) }),
  fixes: fc.record({ applied: fc.boolean(), trim: fc.boolean(), loudness: fc.boolean(), scoreBefore: fc.option(fc.integer({ min: 0, max: 100 }), { nil: undefined }) }),
  rubricVersion: fc.constantFrom("v1", "v2"),
  date: fc.date({ min: new Date(2000, 0, 1), max: new Date(2100, 0, 1), noInvalidDate: true }).map((d) => d.toISOString().slice(0, 10)),
}) as fc.Arbitrary<SheetInput>;

const clean = (s: string | undefined) => (s ?? "").replace(/[\p{Cc}\s]+/gu, " ").trim();
const strip = (s: string) => s.replace(/\s+/g, "");
const mark = (v: number) => String(Math.round(v * 10) / 10);

/** Required strings, derived from the raw input and not from normalizeSheet. */
function required(i: SheetInput): string[] {
  const credit = (s: string | undefined) => Array.from(clean(s)).slice(0, 200).join("").trim() || "Not set";
  const out = [credit(i.title), credit(i.artist), credit(i.writers), `${i.track.total} / 100`, i.rubricVersion, i.date, i.fixes.applied ? "Yes" : "No", `${Math.floor(i.durationSec / 60)}:${String(Math.floor(i.durationSec % 60)).padStart(2, "0")} (${i.durationSec.toFixed(1)} s)`];
  for (const c of i.track.categories) {
    out.push(c.name, `${mark(c.mark)} / ${c.weight}, weight ${c.weight}`);
    const reason = Array.from(clean(c.reason)).slice(0, 200).join("").trim();
    if (reason) out.push(reason);
    for (const m of c.measured) out.push(`${m.name}: ${formatMeasured(m.value, m.unit)}`);
  }
  return out;
}

const htmlText = (html: string) =>
  html
    .replace(/<style>[\s\S]*?<\/style>/, "")
    .replace(/<title>[\s\S]*?<\/title>/, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

describe("P5: exports contain all required one-sheet fields (R3.4)", () => {
  it("HTML text has every field", () => {
    fc.assert(
      fc.property(sheet, (i) => {
        const t = strip(htmlText(buildSheetHtml(i)));
        for (const f of required(i)) expect(t, f).toContain(strip(f));
      }),
      { numRuns: 200 },
    );
  });

  it("PDF text has every field (ASCII-mapped) and the file is structurally valid", () => {
    fc.assert(
      fc.property(sheet, fc.constantFrom("A4", "Letter" as const), (i, page) => {
        const p = parsePdf(buildSheetPdf(i, page));
        const t = strip(p.text);
        for (const f of required(i)) expect(t, f).toContain(strip(asciiSafe(f)));
      }),
      { numRuns: 200 },
    );
  });
});
