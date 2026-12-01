import { buildSheetHtml, buildSheetPdf, isoDate, sheetFileName, type SheetInput } from "../src/shared/onesheet";
import { baseName } from "../src/shared/preview";
import { downloadBlob } from "./download";

interface Props {
  trackName: string;
  /** Everything except the date, which is read when the user downloads. */
  sheet: Omit<SheetInput, "date">;
}

export function OneSheetPanel({ trackName, sheet }: Props) {
  const base = baseName(trackName);
  const input = (): SheetInput => ({ ...sheet, date: isoDate(new Date()) });
  return (
    <section aria-labelledby="sheet-dl-h" className="panel">
      <h2 id="sheet-dl-h">One-sheet</h2>
      <div className="actions">
        <button type="button" onClick={() => downloadBlob(new Blob([buildSheetHtml(input())], { type: "text/html" }), sheetFileName(base, "html"))}>
          Download one-sheet (HTML)
        </button>
        <button type="button" onClick={() => downloadBlob(new Blob([buildSheetPdf(input()) as BlobPart], { type: "application/pdf" }), sheetFileName(base, "pdf"))}>
          Download one-sheet (PDF)
        </button>
      </div>
      <p className="hint">
        Title, artist, writers, duration, total score, the five category marks with reasons and measured numbers, whether fixes were applied, the rubric version and today&apos;s date. The HTML file is self-contained. The PDF is one page and uses plain ASCII text.
      </p>
    </section>
  );
}
