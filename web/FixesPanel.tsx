import { LOUDNESS_TARGET_LUFS, TRUE_PEAK_CEILING_DBTP, type CategoryId } from "../src/shared/rubric";
import { recommendLoudness, recommendTrim, type FixSelection } from "../src/shared/audio/fix";
import type { Analysis } from "../src/shared/audio/analyze";
import type { TrackScore } from "../src/shared/score";
import { formatMeasured } from "../src/shared/load";
import type { FixOutcome } from "./loader";

interface Props {
  original: Analysis;
  selection: FixSelection;
  fixed: FixOutcome | null;
  fixedUrl: string | null;
  fileName: string;
  busy: boolean;
  error: string | null;
  scoreBefore: number;
  track: TrackScore;
  onChange: (next: FixSelection) => void;
}

/** What the user has to do for categories that no audio fix can raise. */
const MANUAL: Partial<Record<CategoryId, string>> = {
  lyrics: "Add lyrics and tap each line in time (Lyrics panel below).",
  metadata: "Fill in title, artist and writers in Credits.",
};

const sec = (v: number) => `${v.toFixed(2)} s`;

export function FixesPanel({ original, selection, fixed, fixedUrl, fileName, busy, error, scoreBefore, track, onChange }: Props) {
  const trim = recommendTrim(original);
  const trimRec = trim.trimStartSec > 0 || trim.trimEndSec > 0;
  const loudRec = recommendLoudness(original);
  const manual = track.categories.filter((c) => c.mark < c.weight && MANUAL[c.id]);
  const any = trimRec || loudRec;
  const downloadName = `${fileName.replace(/\.[^.]+$/, "")}-fixed.wav`;

  return (
    <section aria-labelledby="fix-h" className="panel">
      <h2 id="fix-h">Fixes</h2>
      {!any ? <p className="hint">No audio fix is recommended for this track.</p> : null}

      <ul className="fixes">
        {trimRec ? (
          <li>
            <div className="cat-head">
              <h3>Trim silence</h3>
              <FixButtons applied={selection.trim} busy={busy} onApply={() => onChange({ ...selection, trim: true })} onRevert={() => onChange({ ...selection, trim: false })} />
            </div>
            <p className="reason">
              Measured: leading silence {sec(original.leadingSilenceSec)}, trailing silence {sec(original.trailingSilenceSec)}.{" "}
              {trim.trimStartSec > 0 ? `Remove ${sec(trim.trimStartSec)} from the start. ` : ""}
              {trim.trimEndSec > 0 ? `Remove ${sec(trim.trimEndSec)} from the end. ` : ""}
              Sound is never cut, and lyric times move with the trim.
            </p>
          </li>
        ) : null}
        {loudRec ? (
          <li>
            <div className="cat-head">
              <h3>Set loudness</h3>
              <FixButtons applied={selection.loudness} busy={busy} onApply={() => onChange({ ...selection, loudness: true })} onRevert={() => onChange({ ...selection, loudness: false })} />
            </div>
            <p className="reason">
              Measured: {formatMeasured(original.integratedLufs, "LUFS")}, true peak {formatMeasured(original.truePeakDbtp, "dBTP")}. Target {LOUDNESS_TARGET_LUFS} LUFS with the true peak at or under{" "}
              {TRUE_PEAK_CEILING_DBTP} dBTP.
            </p>
            {fixed && selection.loudness ? (
              <p className="reason">
                Gain applied: {fixed.params.gainDb.toFixed(2)} dB. Loudness reached: {formatMeasured(fixed.analysis.integratedLufs, "LUFS")}, true peak {formatMeasured(fixed.analysis.truePeakDbtp, "dBTP")}.
                {fixed.limitedByPeak ? ` The ${LOUDNESS_TARGET_LUFS} LUFS target is not reachable by gain alone without passing the peak ceiling.` : ""}
              </p>
            ) : null}
          </li>
        ) : null}
      </ul>

      {manual.length > 0 ? (
        <>
          <h3>Needs you</h3>
          <ul className="fixes">
            {manual.map((c) => (
              <li key={c.id}>
                <strong>{c.name}</strong> ({Math.round(c.mark * 10) / 10} of {c.weight}). {MANUAL[c.id]}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <div role="status" aria-live="polite" className="status">
        {busy ? <span className="busy">Measuring the fixed audio.</span> : null}
      </div>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}

      {fixed ? (
        <>
          <p className="before-after" role="status" aria-live="polite">
            Score before: <strong>{scoreBefore}</strong>. After: <strong>{track.total}</strong> (measured again on the fixed audio).
          </p>
          <div className="actions">
            {fixedUrl ? (
              <a className="button" href={fixedUrl} download={downloadName}>
                Download fixed WAV
              </a>
            ) : null}
            <button type="button" disabled={busy} onClick={() => onChange({ trim: false, loudness: false })}>
              Revert all
            </button>
          </div>
          <p className="hint">The original file is never changed. Fixed audio is 16-bit PCM WAV.</p>
        </>
      ) : null}
    </section>
  );
}

function FixButtons({ applied, busy, onApply, onRevert }: { applied: boolean; busy: boolean; onApply: () => void; onRevert: () => void }) {
  return applied ? (
    <button type="button" disabled={busy} onClick={onRevert}>
      Revert
    </button>
  ) : (
    <button type="button" disabled={busy} onClick={onApply}>
      Apply
    </button>
  );
}
