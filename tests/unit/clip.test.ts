import { describe, expect, it } from "vitest";
import { CLIP_MAX_SEC, chooseClipMime, clipFileName, clipWindow } from "../../src/shared/clip";

describe("clipWindow (R-UI-5)", () => {
  it("starts at the playhead and is at most 30 s", () => {
    expect(clipWindow(10, 200)).toEqual({ start: 10, end: 40, length: 30 });
    expect(clipWindow(0, 20)).toEqual({ start: 0, end: 20, length: 20 });
    expect(clipWindow(190, 200)).toEqual({ start: 190, end: 200, length: 10 });
  });
  it("restarts at 0 when less than 1 s remains", () => {
    expect(clipWindow(199.5, 200)).toEqual({ start: 0, end: 30, length: 30 });
    expect(clipWindow(200, 200).start).toBe(0);
  });
  it("copes with bad input", () => {
    expect(clipWindow(NaN, 100).start).toBe(0);
    expect(clipWindow(-5, 100).start).toBe(0);
    expect(clipWindow(5, NaN)).toEqual({ start: 0, end: 0, length: 0 });
    expect(clipWindow(0, 0.5).length).toBe(0.5);
  });
  it("never exceeds the maximum", () => {
    for (const p of [0, 1, 50, 1e6]) expect(clipWindow(p, 1e7).length).toBeLessThanOrEqual(CLIP_MAX_SEC);
  });
});

describe("chooseClipMime", () => {
  it("prefers WebM with Opus", () => {
    expect(chooseClipMime(() => true)).toEqual({ mime: "video/webm;codecs=vp9,opus", ext: "webm" });
  });
  it("falls back to plain WebM", () => {
    expect(chooseClipMime((m) => m === "video/webm")).toEqual({ mime: "video/webm", ext: "webm" });
  });
  it("falls back to MP4 when WebM is unsupported", () => {
    expect(chooseClipMime((m) => m.startsWith("video/mp4"))).toEqual({ mime: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", ext: "mp4" });
  });
  it("returns null when nothing is supported or the check throws", () => {
    expect(chooseClipMime(() => false)).toBeNull();
    expect(chooseClipMime(() => { throw new Error("x"); })).toBeNull();
  });
  it("names the file by view", () => {
    expect(clipFileName("Song", "retro", "webm")).toBe("Song.retro-clip.webm");
  });
});
