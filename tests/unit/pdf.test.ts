import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { asciiSafe, buildPdf, pdfEscape, textWidth, wrapText } from "../../src/shared/pdf";
import { buildSheetPdf } from "../../src/shared/onesheet";
import { parsePdf } from "../helpers/pdf";
import { sampleSheet } from "../helpers/sheet";

describe("pdf writer (R-UI-8)", () => {
  it("writes a structurally valid single page", () => {
    const bytes = buildPdf({ page: "A4", items: [{ kind: "text", x: 50, y: 700, size: 12, text: "Hello (world) \\ test" }, { kind: "rule", x1: 50, y1: 690, x2: 500, y2: 690 }] });
    const p = parsePdf(bytes);
    expect(p.objects).toBe(5);
    expect(p.text).toBe("Hello (world) \\ test");
    expect(String.fromCharCode(...bytes.slice(0, 8))).toBe("%PDF-1.4");
    expect(new TextDecoder("latin1").decode(bytes)).toContain("/BaseFont /Helvetica");
    expect(new TextDecoder("latin1").decode(bytes)).toContain("/MediaBox [0 0 595 842]");
  });

  it("uses Letter when asked", () => {
    expect(new TextDecoder("latin1").decode(buildPdf({ page: "Letter", items: [] }))).toContain("/MediaBox [0 0 612 792]");
  });

  it("escapes parentheses and backslashes", () => {
    expect(pdfEscape("a(b)c\\d")).toBe("a\\(b\\)c\\\\d");
  });

  it("maps characters it cannot encode to ASCII", () => {
    expect(asciiSafe("Caf\u00e9 \u201Cquoted\u201D \u2013 \u00fcber \u2603 \ud83c\udfb5")).toBe('Cafe "quoted" - uber ? ?');
    expect(asciiSafe("a\tb\nc")).toBe("a b c");
  });

  it("keeps long unbroken words inside the line width", () => {
    const lines = wrapText("W".repeat(80) + " tail", 10, 200);
    expect(lines.length).toBeGreaterThan(2);
    for (const l of lines) expect(textWidth(l, 10)).toBeLessThanOrEqual(200 + 1e-6);
  });

  it("builds a valid sheet on A4 and Letter", () => {
    for (const page of ["A4", "Letter"] as const) {
      const p = parsePdf(buildSheetPdf(sampleSheet(), page));
      expect(p.text).toContain("Paper Boats");
      expect(p.text).toContain("87 / 100");
    }
  });
});

const hasPdftotext = spawnSync("pdftotext", ["-v"]).error === undefined;
describe("pdftotext (dev tool)", () => {
  it.skipIf(!hasPdftotext)("extracts the sheet text", () => {
    const dir = mkdtempSync(join(tmpdir(), "plusg-pdf-"));
    try {
      const file = join(dir, "sheet.pdf");
      writeFileSync(file, buildSheetPdf(sampleSheet()));
      const text = execFileSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8" });
      expect(text).toContain("Paper Boats (sample)");
      expect(text).toContain("87 / 100");
      expect(text).toContain("Rubric version: v1");
      expect(text).toContain("Integrated loudness: -14.2 LUFS");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
