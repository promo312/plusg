import { describe, expect, it } from "vitest";
import { buildSheetHtml, cleanText, isoDate, normalizeSheet, sheetFileName, SHEET_TEXT_LIMIT } from "../../src/shared/onesheet";
import { sampleSheet } from "../helpers/sheet";

describe("one-sheet HTML (R-UI-3, R-UI-4)", () => {
  const html = buildSheetHtml(sampleSheet());

  it("is self-contained: no scripts, no network, no external references", () => {
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/https?:|\/\//i);
    expect(html).not.toMatch(/<link|<img|<iframe|@import|url\(/i);
    expect(html).toContain("<style>");
    expect(html).toContain("default-src 'none'");
  });

  it("shows every required field", () => {
    for (const s of ["Paper Boats (sample)", "Artist", "PlusG demo", "Writers", "2:05 (125.3 s)", "87 / 100", "24.5 / 25, weight 25", "Rubric version", "v1", "2026-12-01", "Yes (silence trim, loudness gain). Score before fixes: 71 / 100.", "Integrated loudness: -14.2 LUFS", "Cue coverage: 80.0%", "Missing: no signal"]) {
      expect(html).toContain(s);
    }
  });

  it("escapes markup in user text", () => {
    const h = buildSheetHtml(sampleSheet({ title: `<b>"x"</b> & 'y'` }));
    expect(h).toContain("&lt;b&gt;&quot;x&quot;&lt;/b&gt; &amp; &#39;y&#39;");
    expect(h).not.toContain("<b>");
  });

  it("says Not set for empty credits and No when no fix was applied", () => {
    const n = normalizeSheet(sampleSheet({ title: "  ", artist: undefined, writers: "", fixes: { applied: false } }));
    expect([n.title, n.artist, n.writers, n.fixes]).toEqual(["Not set", "Not set", "Not set", "No"]);
  });

  it("uses no emoji, arrows or dashes as punctuation in its own copy", () => {
    const own = html.replace(/<style>[\s\S]*<\/style>/, "").replace(/<title>[^<]*<\/title>/, "");
    expect(own).not.toMatch(/[\u2013\u2014\u2190-\u21ff\u{1F300}-\u{1FAFF}\u2600-\u27bf]/u);
  });
});

describe("helpers", () => {
  it("cleanText collapses whitespace and clamps", () => {
    expect(cleanText(" a \n\t b\u0007c ")).toBe("a b c");
    expect(Array.from(cleanText("x".repeat(500))).length).toBe(SHEET_TEXT_LIMIT);
  });
  it("isoDate uses local calendar fields", () => {
    expect(isoDate(new Date(2026, 11, 1, 23, 59))).toBe("2026-12-01");
  });
  it("names files beside the track", () => {
    expect(sheetFileName("Song", "pdf")).toBe("Song.onesheet.pdf");
  });
});
