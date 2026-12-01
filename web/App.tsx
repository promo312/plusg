import { useEffect, useRef, useState } from "react";
import { CATEGORIES, RUBRIC_VERSION, LOUDNESS_TARGET_LUFS, THRESHOLDS, TRUE_PEAK_CEILING_DBTP } from "../src/shared/rubric";
import { scoreTrack, type CreditsInput } from "../src/shared/score";
import { formatMeasured, loadErrorMessage } from "../src/shared/load";
import { cuesFromInput, shiftCues, toLyricsInput, type Cue } from "../src/shared/lyrics";
import { encodeWav16 } from "../src/shared/audio/wav";
import type { FixSelection } from "../src/shared/audio/fix";
import { LyricsPanel } from "./LyricsPanel";
import { FixesPanel } from "./FixesPanel";
import { ReleasePanel } from "./ReleasePanel";
import { OneSheetPanel } from "./OneSheetPanel";
import { loadFile, loadSample, renderFixes, type FixOutcome, type Loaded } from "./loader";

const SAMPLE_CREDITS: CreditsInput = { title: "Paper Boats (sample)", artist: "PlusG demo", writers: "PlusG demo" };

export function App() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [credits, setCredits] = useState<CreditsInput>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cues, setCues] = useState<Cue[]>([]);
  const [selection, setSelection] = useState<FixSelection>({ trim: false, loudness: false });
  const [fixed, setFixed] = useState<FixOutcome | null>(null);
  const [fixedUrl, setFixedUrl] = useState<string | null>(null);
  const [fixBusy, setFixBusy] = useState(false);
  const [fixError, setFixError] = useState<string | null>(null);
  /** Cues from before the trim was applied, restored when it is reverted. */
  const [preTrimCues, setPreTrimCues] = useState<Cue[] | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (fixedUrl) URL.revokeObjectURL(fixedUrl); }, [fixedUrl]);

  function clearFix() {
    setSelection({ trim: false, loudness: false });
    setFixed(null);
    setFixedUrl(null);
    setPreTrimCues(null);
    setFixError(null);
  }

  async function changeFixes(next: FixSelection) {
    if (!loaded) return;
    setFixBusy(true);
    setFixError(null);
    try {
      if (!next.trim && !next.loudness) {
        if (preTrimCues) setCues(preTrimCues);
        clearFix();
        return;
      }
      const out = await renderFixes(loaded.original, loaded.analysis, next);
      const wav = encodeWav16(out.channels, loaded.original.sampleRate);
      setFixedUrl(URL.createObjectURL(new Blob([wav as BlobPart], { type: "audio/wav" })));
      setFixed(out);
      setSelection(next);
      if (next.trim && !selection.trim) {
        setPreTrimCues(cues);
        setCues(shiftCues(cues, out.params.trimStartSec, out.analysis.durationSec));
      } else if (!next.trim && selection.trim && preTrimCues) {
        setCues(preTrimCues);
        setPreTrimCues(null);
      }
    } catch {
      setFixError("The fix could not be measured. The sheet still shows the last good result.");
    } finally {
      setFixBusy(false);
    }
  }

  async function run(label: string, work: () => Promise<Loaded>, nextCredits?: CreditsInput) {
    setBusy(label);
    setError(null);
    try {
      const result = await work();
      if (loaded) URL.revokeObjectURL(loaded.audioUrl);
      clearFix();
      setLoaded(result);
      setCues(cuesFromInput(result.lyrics, result.analysis.durationSec));
      if (nextCredits) setCredits(nextCredits);
    } catch (e) {
      setError(loadErrorMessage(e)); // the previous sheet stays on screen
    } finally {
      setBusy(null);
    }
  }

  const current = fixed ? fixed.analysis : loaded?.analysis;
  const track = loaded && current ? scoreTrack(current, toLyricsInput(cues), credits) : null;
  const scoreBefore = loaded ? scoreTrack(loaded.analysis, toLyricsInput(preTrimCues ?? cues), credits).total : 0;

  return (
    <main className="sheet">
      <header>
        <h1>PlusG</h1>
        <p className="tagline">Measure. Fix. Release.</p>
      </header>

      <section aria-labelledby="load-h" className="panel">
        <h2 id="load-h">Load a track</h2>
        <div className="actions">
          <button type="button" disabled={busy !== null} onClick={() => run("Measuring the sample", loadSample, SAMPLE_CREDITS)}>
            Try the sample
          </button>
          <label className="file-label">
            <span>Or choose a WAV or MP3 file</span>
            <input
              ref={fileInput}
              type="file"
              accept=".wav,.mp3,audio/wav,audio/mpeg"
              disabled={busy !== null}
              onChange={(e) => {
                const f = e.currentTarget.files?.[0];
                e.currentTarget.value = "";
                if (f) void run(`Measuring ${f.name}`, () => loadFile(f), {});
              }}
            />
          </label>
        </div>
        <p className="hint">Files stay in your browser. Up to 100 MB and 10 minutes.</p>
        <div role="status" aria-live="polite" className="status">
          {busy ? <span className="busy">{busy}. This can take a few seconds.</span> : null}
        </div>
        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : null}
      </section>

      {track && loaded ? (
        <section aria-labelledby="sheet-h" className="panel">
          <h2 id="sheet-h">A&amp;R sheet: {loaded.name}</h2>
          <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            Score {track.total} out of 100.
          </p>
          <p className="total" aria-hidden="true">
            <span className="total-num">{track.total}</span>
            <span className="total-of"> / 100</span>
          </p>

          <ul className="cats">
            {track.categories.map((c) => (
              <li key={c.id}>
                <div className="cat-head">
                  <h3>{c.name}</h3>
                  <span className="mark">
                    {Math.round(c.mark * 10) / 10} / {c.weight}
                  </span>
                </div>
                <p className="reason">{c.reason}</p>
                <dl className="measured">
                  {c.measured.map((m) => (
                    <div key={m.name}>
                      <dt>{m.name}</dt>
                      <dd>{formatMeasured(m.value, m.unit)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>

          <h3>Credits</h3>
          <div className="credits">
            {(["title", "artist", "writers"] as const).map((k) => (
              <label key={k}>
                <span>{k[0]!.toUpperCase() + k.slice(1)}</span>
                <input type="text" value={credits[k] ?? ""} onChange={(e) => setCredits({ ...credits, [k]: e.currentTarget.value })} />
              </label>
            ))}
          </div>
          <p className="hint">Fixes, lyrics and the Release panel are below.</p>
        </section>
      ) : null}

      {track && loaded ? (
        <FixesPanel
          original={loaded.analysis}
          selection={selection}
          fixed={fixed}
          fixedUrl={fixedUrl}
          fileName={loaded.name}
          busy={fixBusy}
          error={fixError}
          scoreBefore={scoreBefore}
          track={track}
          onChange={(n) => void changeFixes(n)}
        />
      ) : null}

      {loaded && current ? (
        <LyricsPanel key={`lyrics-${fixedUrl ?? loaded.audioUrl}`} audioUrl={fixedUrl ?? loaded.audioUrl} duration={current.durationSec} fileName={loaded.name} cues={cues} onChange={setCues} />
      ) : null}

      {loaded && current ? (
        <ReleasePanel key={`release-${fixedUrl ?? loaded.audioUrl}`} audioUrl={fixedUrl ?? loaded.audioUrl} trackName={loaded.name} fixed={fixed !== null} duration={current.durationSec} cues={cues} />
      ) : null}

      {track && loaded && current ? (
        <OneSheetPanel
          trackName={loaded.name}
          sheet={{
            ...credits,
            durationSec: current.durationSec,
            track,
            fixes: { applied: fixed !== null, trim: selection.trim, loudness: selection.loudness, scoreBefore: fixed ? scoreBefore : undefined },
            rubricVersion: RUBRIC_VERSION,
          }}
        />
      ) : null}

      <section aria-labelledby="rubric-h" className="panel">
        <h2 id="rubric-h">How the score works</h2>
        <ul className="rubric">
          {CATEGORIES.map((c) => (
            <li key={c.id}>
              <span>{c.name}</span>
              <strong>{c.weight}</strong>
            </li>
          ))}
        </ul>
        <p className="hint">
          Targets: {LOUDNESS_TARGET_LUFS} LUFS integrated, true peak at or under {TRUE_PEAK_CEILING_DBTP} dBTP, leading silence up to{" "}
          {THRESHOLDS.leadingSilenceMaxSec} s, trailing silence up to {THRESHOLDS.trailingSilenceMaxSec} s, length {THRESHOLDS.minDurationSec} to{" "}
          {THRESHOLDS.maxDurationSec} s. Full thresholds are in docs/RUBRIC.md.
        </p>
      </section>
    </main>
  );
}
