import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CdgDecoder, PRESETS, SCREEN_H, SCREEN_W, encodeCdg, presetByName } from "../src/shared/cdg";
import type { Cue } from "../src/shared/lyrics";
import { baseName, formatClock, integerScale, lyricWindow, pairedNames, syncDecoder } from "../src/shared/preview";
import { chooseClipMime, clipFileName, clipWindow } from "../src/shared/clip";
import { downloadBlob } from "./download";

interface Props {
  audioUrl: string;
  /** Name of the loaded track, used for the paired download names. */
  trackName: string;
  fixed: boolean;
  /** Current duration in seconds, after any trim. */
  duration: number;
  cues: Cue[];
}

/** Wrap text to the canvas width using the current ctx font. */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (line && ctx.measureText(test).width > maxW) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/** `fixed` draws at an exact pixel size (used for the off-screen clip canvas). */
function drawModern(canvas: HTMLCanvasElement, cues: Cue[], t: number, fixed?: { w: number; h: number }) {
  const dpr = fixed ? 1 : window.devicePixelRatio || 1;
  const w = fixed ? fixed.w : canvas.clientWidth;
  const h = fixed ? fixed.h : canvas.clientHeight;
  if (w === 0 || h === 0) return;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#12151c";
  ctx.fillRect(0, 0, w, h);
  const win = lyricWindow(cues, t);
  const maxW = w * 0.86;
  const family = "system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const small = Math.max(12, Math.round(w / 30));
  const big = Math.max(18, Math.round(w / 15));

  const block = (text: string, size: number, weight: number, color: string, cy: number, maxLines: number) => {
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.fillStyle = color;
    const lines = wrap(ctx, text, maxW).slice(0, maxLines);
    const lh = size * 1.3;
    lines.forEach((l, i) => ctx.fillText(l, w / 2, cy + (i - (lines.length - 1) / 2) * lh));
  };
  if (win.current) {
    block(win.prev, small, 400, "#9b988f", h * 0.2, 1);
    block(win.current, big, 700, "#f1e9c8", h * 0.5, 3);
    block(win.next, small, 400, "#8d8a83", h * 0.82, 1);
  } else {
    block(win.next ? "Next line" : "No timed lyrics", small, 400, "#9b988f", h * 0.35, 1);
    block(win.next, big * 0.8, 600, "#8d8a83", h * 0.6, 2);
  }
}

const CLIP_UNAVAILABLE = "Clip export is not available in this browser because it cannot record media (no MediaRecorder). Try a current Chrome, Edge, Firefox or Safari.";
const CLIP_SIZE = { retro: { w: SCREEN_W * 3, h: SCREEN_H * 3 }, modern: { w: 960, h: 540 } } as const;
type ClipView = keyof typeof CLIP_SIZE;

/** Resolve on the next `seeked`, or after a short timeout. */
function seekTo(a: HTMLAudioElement, t: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      a.removeEventListener("seeked", done);
      resolve();
    };
    a.addEventListener("seeked", done);
    setTimeout(done, 750);
    a.currentTime = t;
  });
}

export function ReleasePanel({ audioUrl, trackName, fixed, duration, cues }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const retro = useRef<HTMLCanvasElement>(null);
  const modern = useRef<HTMLCanvasElement>(null);
  const retroBox = useRef<HTMLDivElement>(null);
  const decoder = useRef(new CdgDecoder());
  const decoderStream = useRef<Uint8Array | null>(null);
  const image = useRef<ImageData | null>(null);
  const [presetName, setPresetName] = useState(PRESETS[0]!.name);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [scale, setScale] = useState<number | null>(null);
  const [cdgUrl, setCdgUrl] = useState<string | null>(null);
  const [clipView, setClipView] = useState<ClipView>("retro");
  const [recSecs, setRecSecs] = useState<number | null>(null);
  const [clipMsg, setClipMsg] = useState<string | null>(null);
  /** Created on the first clip. The element source must stay connected to the speakers afterwards. */
  const graph = useRef<{ ctx: AudioContext; dest: MediaStreamAudioDestinationNode } | null>(null);
  const session = useRef<{ stop: (save: boolean) => void } | null>(null);
  const paintClip = useRef<(() => void) | null>(null);
  const clipMime = useMemo(
    () => (typeof MediaRecorder === "undefined" ? null : chooseClipMime((m) => MediaRecorder.isTypeSupported(m))),
    [],
  );

  // One encoded stream, used for the download and for the retro preview (R-CDG-6).
  const [stream, setStream] = useState<Uint8Array>(() => new Uint8Array(0));
  useEffect(() => {
    setStream(encodeCdg(cues, duration, { preset: presetByName(presetName) }));
  }, [cues, duration, presetName]);

  useEffect(() => {
    if (stream.length === 0) return;
    const url = URL.createObjectURL(new Blob([stream as BlobPart], { type: "application/octet-stream" }));
    setCdgUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [stream]);

  const currentLine = lyricWindow(cues, time).current;
  const names = pairedNames(trackName, fixed);
  const cuesRef = useRef(cues);
  cuesRef.current = cues;
  const streamRef = useRef(stream);
  streamRef.current = stream;

  const draw = useCallback(() => {
    const a = audio.current;
    const t = a ? Math.min(a.currentTime, duration) : 0;
    const s = streamRef.current;
    const rc = retro.current;
    if (rc && s.length > 0) {
      if (decoderStream.current !== s) {
        decoder.current = new CdgDecoder();
        decoderStream.current = s;
      }
      syncDecoder(decoder.current, s, t);
      const ctx = rc.getContext("2d");
      if (ctx) {
        image.current ??= ctx.createImageData(SCREEN_W, SCREEN_H);
        image.current.data.set(decoder.current.toRgba());
        ctx.putImageData(image.current, 0, 0);
      }
    }
    if (modern.current) drawModern(modern.current, cuesRef.current, t);
    setTime((prev) => (Math.abs(prev - t) >= 0.05 ? t : prev));
    paintClip.current?.();
  }, [duration]);

  // Redraw when anything the previews depend on changes, and once the layout is known.
  useEffect(() => {
    draw();
  }, [draw, stream, cues]);

  // requestAnimationFrame loop while playing.
  useEffect(() => {
    if (!playing) return;
    let id = requestAnimationFrame(function tick() {
      draw();
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [playing, draw]);

  // Audio events, and pause when another audio element (tap-along) starts.
  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    const onPlay = () => {
      setPlaying(true);
      void graph.current?.ctx.resume();
    };
    const onPause = () => setPlaying(false);
    const onSeek = () => draw();
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onPause);
    a.addEventListener("ended", onPause);
    a.addEventListener("seeked", onSeek);
    a.addEventListener("loadedmetadata", onSeek);
    const others = (e: Event) => {
      if (e.target !== a && e.target instanceof HTMLAudioElement) a.pause();
    };
    document.addEventListener("play", others, true);
    return () => {
      a.removeEventListener("play", onPlay);
      a.removeEventListener("pause", onPause);
      a.removeEventListener("ended", onPause);
      a.removeEventListener("seeked", onSeek);
      a.removeEventListener("loadedmetadata", onSeek);
      document.removeEventListener("play", others, true);
    };
  }, [draw]);

  // Integer scale for the retro canvas where the width allows, otherwise fit to width.
  useEffect(() => {
    const box = retroBox.current;
    if (!box) return;
    const measure = () => setScale(integerScale(box.clientWidth));
    measure();
    const ro = new ResizeObserver(() => {
      measure();
      draw();
    });
    ro.observe(box);
    return () => ro.disconnect();
  }, [draw]);

  // Leaving the panel ends a running clip without saving and releases the audio graph.
  useEffect(
    () => () => {
      session.current?.stop(false);
      void graph.current?.ctx.close();
      graph.current = null;
    },
    [],
  );

  async function startClip() {
    const a = audio.current;
    if (!a || session.current) return;
    setClipMsg(null);
    if (!clipMime || typeof AudioContext === "undefined" || !HTMLCanvasElement.prototype.captureStream) {
      setClipMsg(CLIP_UNAVAILABLE);
      return;
    }
    const win = clipWindow(a.currentTime, duration);
    if (win.length <= 0) {
      setClipMsg("There is nothing to record. The track has no length.");
      return;
    }
    try {
      if (!graph.current) {
        const ctx = new AudioContext();
        const src = ctx.createMediaElementSource(a);
        const dest = ctx.createMediaStreamDestination();
        src.connect(ctx.destination); // keeps normal playback audible
        src.connect(dest);
        graph.current = { ctx, dest };
      }
      const { ctx, dest } = graph.current;
      await ctx.resume();

      const size = CLIP_SIZE[clipView];
      const out = document.createElement("canvas");
      out.width = size.w;
      out.height = size.h;
      const octx = out.getContext("2d");
      if (!octx) throw new Error("no 2d context");
      const paint = () => {
        const t = Math.min(a.currentTime, duration);
        if (clipView === "retro" && retro.current) {
          octx.imageSmoothingEnabled = false;
          octx.drawImage(retro.current, 0, 0, size.w, size.h);
        } else if (clipView === "modern") drawModern(out, cuesRef.current, t, size);
      };

      a.pause();
      await seekTo(a, win.start);
      draw();
      paint();

      const stream = new MediaStream([...out.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
      const recorder = new MediaRecorder(stream, { mimeType: clipMime.mime });
      const chunks: Blob[] = [];
      let save = true;
      let timer = 0;
      let guard = 0;
      let ended = false;
      const fileName = clipFileName(baseName(trackName), clipView, clipMime.ext);

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onerror = () => {
        save = false;
        setClipMsg("Recording failed. Playback is unaffected. Try again.");
      };
      recorder.onstop = () => {
        ended = true;
        window.clearInterval(timer);
        window.clearTimeout(guard);
        paintClip.current = null;
        session.current = null;
        stream.getVideoTracks().forEach((tr) => tr.stop());
        setRecSecs(null);
        if (save && chunks.length > 0) {
          downloadBlob(new Blob(chunks, { type: clipMime.mime.split(";")[0] }), fileName);
          setClipMsg(`Saved ${fileName}.`);
        }
      };
      const stop = (keep: boolean) => {
        if (ended) return;
        save = keep;
        window.clearInterval(timer);
        if (recorder.state !== "inactive") recorder.stop();
        a.pause();
      };
      session.current = { stop };
      paintClip.current = paint;
      recorder.start(500);
      setRecSecs(0);
      try {
        await a.play();
      } catch {
        stop(false);
        setClipMsg("The browser did not allow playback, so nothing was recorded. Press Play once, then try again.");
        return;
      }
      timer = window.setInterval(() => {
        const done = a.currentTime - win.start;
        setRecSecs(Math.max(0, Math.min(done, win.length)));
        if (a.currentTime >= win.end - 0.02 || a.paused || a.ended) stop(true);
      }, 100);
      guard = window.setTimeout(() => stop(true), (win.length + 3) * 1000);
    } catch {
      session.current?.stop(false);
      session.current = null;
      paintClip.current = null;
      setRecSecs(null);
      setClipMsg("The clip could not be recorded in this browser. Playback is unaffected.");
    }
  }

  function toggle() {
    const a = audio.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => setPlaying(false));
    else a.pause();
  }

  function seek(v: number) {
    const a = audio.current;
    if (!a) return;
    a.currentTime = v;
    draw();
  }

  const retroStyle = useMemo(
    () => (scale ? { width: SCREEN_W * scale, height: SCREEN_H * scale } : { width: "100%", aspectRatio: `${SCREEN_W} / ${SCREEN_H}` }),
    [scale],
  );

  return (
    <section aria-labelledby="release-h" className="panel">
      <h2 id="release-h">Release</h2>

      <div className="actions">
        <a className="button" href={cdgUrl ?? undefined} download={names.cdg} aria-disabled={!cdgUrl}>
          Download .cdg
        </a>
        <a className="button" href={audioUrl} download={names.audio}>
          Download audio
        </a>
      </div>
      <p className="hint">
        {names.cdg} and {names.audio} share a base name so a player can pair them. The .cdg follows the current lyrics{fixed ? ", the fixed audio and its trim" : ""}.
      </p>

      <fieldset className="presets">
        <legend>Retro palette</legend>
        {PRESETS.map((p) => (
          <button key={p.name} type="button" aria-pressed={presetName === p.name} onClick={() => setPresetName(p.name)}>
            {p.name}
          </button>
        ))}
      </fieldset>

      <audio ref={audio} key={audioUrl} src={audioUrl} preload="auto" className="release-audio" aria-hidden="true" />
      <div className="transport">
        <button type="button" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
          {playing ? "Pause" : "Play"}
        </button>
        <input
          type="range"
          aria-label="Seek"
          min={0}
          max={Math.max(duration, 0.01)}
          step={0.01}
          value={Math.min(time, duration)}
          onChange={(e) => seek(Number(e.currentTarget.value))}
        />
        <span className="clock">
          {formatClock(time)} / {formatClock(duration)}
        </span>
      </div>

      <h3>Retro preview</h3>
      <div className="retro-box" ref={retroBox}>
        <canvas ref={retro} width={SCREEN_W} height={SCREEN_H} className="retro" style={retroStyle} role="img" aria-label="Retro lyric preview decoded from the .cdg stream. The current line is written below the previews." />
      </div>
      <p className="hint">
        An homage to CD+G (1985). It decodes the same bytes you download, following the documented packet format, and may not play on every legacy player.
      </p>

      <h3>Modern preview</h3>
      <canvas ref={modern} className="modern" role="img" aria-label="Modern lyric preview. The current line is written below." />
      <p className="current-line" aria-live="polite" aria-atomic="true">
        <span className="hint">Current line: </span>
        {currentLine || "none"}
      </p>

      <h3>Preview clip</h3>
      <fieldset className="presets">
        <legend>Clip view</legend>
        {(["retro", "modern"] as const).map((v) => (
          <button key={v} type="button" aria-pressed={clipView === v} disabled={recSecs !== null} onClick={() => setClipView(v)}>
            {v === "retro" ? "Retro" : "Modern"}
          </button>
        ))}
      </fieldset>
      <div className="actions clip-actions">
        <button type="button" disabled={recSecs !== null || !clipMime} onClick={() => void startClip()}>
          Export preview clip
        </button>
        {recSecs !== null ? (
          <button type="button" onClick={() => session.current?.stop(true)}>
            Stop recording
          </button>
        ) : null}
      </div>
      <div role="status" aria-live="polite" className="status">
        {recSecs !== null ? <span className="busy">Recording {formatClock(recSecs)}. The clip plays in real time.</span> : (clipMsg ?? (clipMime ? null : CLIP_UNAVAILABLE))}
      </div>
      <p className="hint">Records up to 30 seconds from the current position, with the audio, as WebM (MP4 where the browser can only record MP4).</p>
    </section>
  );
}
