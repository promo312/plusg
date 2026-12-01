import { analyze, type Analysis } from "../src/shared/audio/analyze";
import { runFixes, type FixParams, type FixSelection } from "../src/shared/audio/fix";

export interface AnalyzeRequest {
  channels: Float32Array[];
  sampleRate: number;
  /** When set, `base` is the measurement of `channels` and the selected fixes are rendered and re-measured. */
  fix?: { base: Analysis; selection: FixSelection };
}
export type AnalyzeResponse =
  | { ok: true; analysis: Analysis; fixed?: { channels: Float32Array[]; params: FixParams; limitedByPeak: boolean } }
  | { ok: false };

self.onmessage = (ev: MessageEvent<AnalyzeRequest>) => {
  let res: AnalyzeResponse;
  let transfer: ArrayBuffer[] = [];
  try {
    const { channels, sampleRate, fix } = ev.data;
    if (fix) {
      const r = runFixes(channels, sampleRate, fix.base, fix.selection);
      res = { ok: true, analysis: r.analysis, fixed: { channels: r.channels, params: r.params, limitedByPeak: r.limitedByPeak } };
      transfer = r.channels.map((c) => c.buffer as ArrayBuffer);
    } else {
      res = { ok: true, analysis: analyze(channels, sampleRate) };
    }
  } catch {
    res = { ok: false };
  }
  (self as unknown as { postMessage(m: AnalyzeResponse, t: ArrayBuffer[]): void }).postMessage(res, transfer);
};
