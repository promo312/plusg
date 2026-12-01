import type { Analysis } from "../src/shared/audio/analyze";
import type { FixParams, FixSelection } from "../src/shared/audio/fix";
import { LoadError, checkDecoded, checkFileBeforeDecode, wavSampleRate } from "../src/shared/load";
import type { LyricsInput } from "../src/shared/score";
import type { AnalyzeRequest, AnalyzeResponse } from "./analyze.worker";
import sampleWavUrl from "../fixtures/sample.wav?url";
import sampleCuesUrl from "../fixtures/sample.cues.json?url";
import sampleLyricsUrl from "../fixtures/sample.lyrics.txt?url";

export interface Loaded {
  name: string;
  analysis: Analysis;
  /** Decoded original. Never modified; fixes render copies of it. */
  original: { channels: Float32Array[]; sampleRate: number };
  lyrics: LyricsInput | null;
  /** Object URL of the audio, for playback in the tap-along panel. */
  audioUrl: string;
}

async function decode(bytes: ArrayBuffer): Promise<{ channels: Float32Array[]; sampleRate: number }> {
  const rate = Math.min(96000, Math.max(8000, wavSampleRate(new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 4096))) ?? 44100));
  let buffer: AudioBuffer;
  try {
    buffer = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes);
  } catch {
    throw new LoadError("undecodable");
  }
  const channels: Float32Array[] = [];
  for (let i = 0; i < buffer.numberOfChannels; i++) channels.push(buffer.getChannelData(i).slice());
  return { channels, sampleRate: buffer.sampleRate };
}

function callWorker(req: AnalyzeRequest): Promise<AnalyzeResponse & { ok: true }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./analyze.worker.ts", import.meta.url), { type: "module" });
    const done = (fn: () => void) => {
      worker.terminate();
      fn();
    };
    worker.onmessage = (ev: MessageEvent<AnalyzeResponse>) =>
      done(() => (ev.data.ok ? resolve(ev.data) : reject(new LoadError("unknown"))));
    worker.onerror = () => done(() => reject(new LoadError("unknown")));
    worker.postMessage(req, req.channels.map((c) => c.buffer));
  });
}

/** The worker gets copies, so the original stays intact on this thread. */
const copy = (channels: Float32Array[]) => channels.map((c) => c.slice());

export interface FixOutcome {
  analysis: Analysis;
  channels: Float32Array[];
  params: FixParams;
  limitedByPeak: boolean;
}

export async function renderFixes(original: Loaded["original"], base: Analysis, selection: FixSelection): Promise<FixOutcome> {
  const r = await callWorker({ channels: copy(original.channels), sampleRate: original.sampleRate, fix: { base, selection } });
  if (!r.fixed) throw new LoadError("unknown");
  return { analysis: r.analysis, ...r.fixed };
}

async function measure(bytes: ArrayBuffer): Promise<{ analysis: Analysis; original: Loaded["original"] }> {
  const { channels, sampleRate } = await decode(bytes);
  const bad = checkDecoded(channels, sampleRate);
  if (bad) throw new LoadError(bad);
  const { analysis } = await callWorker({ channels: copy(channels), sampleRate });
  return { analysis, original: { channels, sampleRate } };
}

export async function loadFile(file: File): Promise<Loaded> {
  const bad = checkFileBeforeDecode(file);
  if (bad) throw new LoadError(bad);
  const bytes = await file.arrayBuffer();
  const { analysis, original } = await measure(bytes.slice(0));
  return { name: file.name, analysis, original, lyrics: null, audioUrl: URL.createObjectURL(new Blob([bytes], { type: file.type || "audio/mpeg" })) };
}

export async function loadSample(): Promise<Loaded> {
  const get = async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new LoadError("unknown");
    return r;
  };
  const [wav, cues] = await Promise.all([get(sampleWavUrl), get(sampleCuesUrl)]);
  void sampleLyricsUrl; // shipped beside the cues; the cues carry the same line text
  const lyrics = (await cues.json()) as LyricsInput;
  const bytes = await wav.arrayBuffer();
  const { analysis, original } = await measure(bytes.slice(0));
  return { name: "sample.wav", analysis, original, lyrics, audioUrl: URL.createObjectURL(new Blob([bytes], { type: "audio/wav" })) };
}
