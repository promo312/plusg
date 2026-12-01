import { describe, expect, it } from "vitest";
import { CdgDecoder, PACKETS_PER_SEC, encodeCdg, packetAtTime, presetByName } from "../../src/shared/cdg/index";
import { currentCueIndex, formatClock, integerScale, lyricWindow, pairedNames, syncDecoder } from "../../src/shared/preview";
import type { Cue } from "../../src/shared/lyrics";

const cues: Cue[] = [
  { time: 1, text: "one" },
  { time: 3, text: "two" },
  { time: null, text: "untimed" },
  { time: 5, text: "three" },
];

describe("time to packet index (R-CDG-2)", () => {
  it("maps seconds to 300 packets per second", () => {
    expect(packetAtTime(0)).toBe(0);
    expect(packetAtTime(1)).toBe(PACKETS_PER_SEC);
    expect(packetAtTime(2.5)).toBe(750);
    expect(packetAtTime(-1)).toBe(0);
    expect(packetAtTime(Number.NaN)).toBe(0);
  });
});

describe("current line lookup (R-UI-2)", () => {
  it("finds the last timed cue at or before the time", () => {
    expect(currentCueIndex(cues, 0.5)).toBe(-1);
    expect(currentCueIndex(cues, 1)).toBe(0);
    expect(currentCueIndex(cues, 4.99)).toBe(1);
    expect(currentCueIndex(cues, 99)).toBe(2);
  });
  it("skips untimed cues in the window", () => {
    expect(lyricWindow(cues, 0)).toEqual({ prev: "", current: "", next: "one" });
    expect(lyricWindow(cues, 3.5)).toEqual({ prev: "one", current: "two", next: "three" });
    expect(lyricWindow(cues, 6)).toEqual({ prev: "two", current: "three", next: "" });
    expect(lyricWindow([], 1)).toEqual({ prev: "", current: "", next: "" });
  });
});

describe("incremental decode (R-CDG-6)", () => {
  const stream = encodeCdg(cues, 8, { preset: presetByName("Night") });
  it("reuses state going forward and matches a fresh decode", () => {
    const d = new CdgDecoder();
    const first = syncDecoder(d, stream, 2);
    expect(first).toBe(packetAtTime(2));
    const more = syncDecoder(d, stream, 4);
    expect(more).toBe(packetAtTime(4) - packetAtTime(2));
    expect(d.pixels).toEqual(new CdgDecoder().seekTime(stream, 4).pixels);
    expect(syncDecoder(d, stream, 4)).toBe(0);
  });
  it("restarts from zero on a seek back", () => {
    const d = new CdgDecoder();
    syncDecoder(d, stream, 6);
    const applied = syncDecoder(d, stream, 2);
    expect(applied).toBe(packetAtTime(2));
    expect(d.position).toBe(packetAtTime(2));
    expect(d.pixels).toEqual(new CdgDecoder().seekTime(stream, 2).pixels);
  });
});

describe("retro scale (R-UI-1)", () => {
  it("returns whole factors and null below one screen width", () => {
    expect(integerScale(299)).toBeNull();
    expect(integerScale(300)).toBe(1);
    expect(integerScale(899)).toBe(2);
    expect(integerScale(900)).toBe(3);
    expect(integerScale(Number.NaN)).toBeNull();
  });
});

describe("download names (R3.1)", () => {
  it("pairs .cdg with the audio by base name", () => {
    expect(pairedNames("Paper Boats.wav", false)).toEqual({ cdg: "Paper Boats.cdg", audio: "Paper Boats.wav" });
    expect(pairedNames("song.mp3", false)).toEqual({ cdg: "song.cdg", audio: "song.mp3" });
    expect(pairedNames("song.mp3", true)).toEqual({ cdg: "song.cdg", audio: "song.wav" });
    expect(pairedNames("C:\\x\\a/b/odd:name?.WAV", true)).toEqual({ cdg: "odd_name_.cdg", audio: "odd_name_.wav" });
    expect(pairedNames("", true)).toEqual({ cdg: "track.cdg", audio: "track.wav" });
  });
});

describe("clock", () => {
  it("formats m:ss", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(75.9)).toBe("1:15");
    expect(formatClock(Number.NaN)).toBe("0:00");
  });
});
