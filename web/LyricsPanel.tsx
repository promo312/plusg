import { useEffect, useRef, useState } from "react";
import {
  NUDGE_STEP_SEC,
  exportCuesJson,
  formatCueTime,
  importCuesJson,
  nudge,
  parseAny,
  recordTap,
  resetTiming,
  type Cue,
} from "../src/shared/lyrics";

interface Props {
  audioUrl: string;
  duration: number;
  fileName: string;
  cues: Cue[];
  onChange: (cues: Cue[]) => void;
}

export function LyricsPanel({ audioUrl, duration, fileName, cues, onChange }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const [draft, setDraft] = useState("");
  const [tapping, setTapping] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const cuesRef = useRef(cues);
  cuesRef.current = cues;

  const untimed = cues.findIndex((c) => c.time === null);
  const allTimed = cues.length > 0 && untimed < 0;

  function tap() {
    const a = audio.current;
    if (!a || a.paused) return;
    onChange(recordTap(cuesRef.current, a.currentTime, duration));
  }
  const tapRef = useRef(tap);
  tapRef.current = tap;

  // Only one audio element plays at a time (R4.6). The Release panel does the same for itself.
  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    const others = (e: Event) => {
      if (e.target !== a && e.target instanceof HTMLAudioElement) a.pause();
    };
    document.addEventListener("play", others, true);
    return () => document.removeEventListener("play", others, true);
  }, []);

  useEffect(() => {
    if (!tapping) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.tagName === "BUTTON")) return;
      e.preventDefault();
      tapRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tapping]);

  function useDraft() {
    const next = parseAny(draft, duration);
    if (next.length === 0) {
      setMessage("Paste at least one line of lyrics.");
      return;
    }
    onChange(next);
    setMessage(`${next.length} lines loaded, ${next.filter((c) => c.time !== null).length} with times.`);
  }

  function importJson(file: File) {
    void file.text().then((t) => {
      try {
        onChange(importCuesJson(t, duration));
        setMessage("Cue file imported.");
      } catch (e) {
        setMessage(e instanceof Error ? e.message : "Could not import that file.");
      }
    });
  }

  function download() {
    const url = URL.createObjectURL(new Blob([exportCuesJson(cues, fileName)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "cues.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section aria-labelledby="lyrics-h" className="panel">
      <h2 id="lyrics-h">Lyrics</h2>

      {cues.length === 0 ? (
        <p className="hint">Paste your lyrics, one line per row. Lines starting with [mm:ss.xx] keep those times.</p>
      ) : null}
      <label className="lyr-paste">
        <span>Paste lyrics</span>
        <textarea rows={4} value={draft} onChange={(e) => setDraft(e.currentTarget.value)} />
      </label>
      <div className="actions">
        <button type="button" onClick={useDraft}>Use these lyrics</button>
        <label className="file-label">
          <span>Import a cue file (JSON)</span>
          <input type="file" accept=".json,application/json" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) importJson(f); }} />
        </label>
      </div>
      <div role="status" aria-live="polite" className="status">{message}</div>

      <audio ref={audio} aria-label="Track audio for tap along" src={audioUrl} controls preload="auto" className="lyr-audio" />

      {cues.length > 0 ? (
        <>
          <div className="actions">
            <button type="button" aria-pressed={tapping} onClick={() => setTapping(!tapping)}>
              {tapping ? "Stop tap along" : "Tap along"}
            </button>
            <button type="button" onClick={() => { onChange(resetTiming(cues)); setMessage("Timing reset."); }}>Reset timing</button>
            <button type="button" onClick={download}>Export cues (JSON)</button>
          </div>
          {tapping ? (
            <div className="tap-zone">
              <p className="hint">
                {allTimed ? "Every line has a time." : `Play the audio, then tap as each line starts. Next: ${cues[untimed]!.text}`}
              </p>
              <button type="button" className="tap-btn" disabled={allTimed} onClick={tap}>Tap</button>
              <p className="hint">You can also press the space bar. Taps count only while the audio plays.</p>
            </div>
          ) : null}
          <ol className="cue-list">
            {cues.map((c, i) => (
              <li key={i} className={i === untimed && tapping ? "next" : undefined}>
                <span className="cue-time">{formatCueTime(c.time)}</span>
                <span className="cue-text">{c.text}</span>
                <span className="cue-btns">
                  <button type="button" disabled={c.time === null} aria-label={`Nudge line ${i + 1} earlier by 50 ms`} onClick={() => onChange(nudge(cues, i, -NUDGE_STEP_SEC, duration))}>Earlier</button>
                  <button type="button" disabled={c.time === null} aria-label={`Nudge line ${i + 1} later by 50 ms`} onClick={() => onChange(nudge(cues, i, NUDGE_STEP_SEC, duration))}>Later</button>
                </span>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </section>
  );
}
