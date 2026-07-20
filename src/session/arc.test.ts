import { describe, expect, it } from "vitest";
import { DEFAULT_ARC, arcEnvelope, envelopeToDb, isComplete, remainingSeconds } from "./arc";

describe("session arc", () => {
  it("eases in from silence over the intro window", () => {
    expect(arcEnvelope(0, DEFAULT_ARC)).toBe(0);
    const mid = arcEnvelope(DEFAULT_ARC.introMs / 2, DEFAULT_ARC);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(arcEnvelope(DEFAULT_ARC.introMs, DEFAULT_ARC)).toBe(1);
    expect(arcEnvelope(DEFAULT_ARC.introMs * 5, DEFAULT_ARC)).toBe(1); // holds at full presence
  });

  it("tapers back to silence across the outro of a timed session", () => {
    const arc = { introMs: 10_000, outroMs: 20_000, totalMs: 60_000 };
    expect(arcEnvelope(30_000, arc)).toBe(1); // still in the sustain
    expect(arcEnvelope(50_000, arc)).toBeLessThan(1); // inside the outro, fading
    expect(arcEnvelope(60_000, arc)).toBe(0); // fully wound down at the end
    expect(arcEnvelope(120_000, arc)).toBe(0); // stays down past the end
  });

  it("reports completion and remaining time only for timed sessions", () => {
    const arc = { introMs: 1_000, outroMs: 1_000, totalMs: 60_000 };
    expect(isComplete(59_999, arc)).toBe(false);
    expect(isComplete(60_000, arc)).toBe(true);
    expect(remainingSeconds(45_000, arc)).toBe(15);
    expect(remainingSeconds(30_000, DEFAULT_ARC)).toBeNull(); // open session
    expect(isComplete(10 ** 9, DEFAULT_ARC)).toBe(false);
  });

  it("maps the envelope to a monotonic dB gain from floor to unity", () => {
    expect(envelopeToDb(1)).toBe(0);
    expect(envelopeToDb(0)).toBe(-60);
    expect(envelopeToDb(0.5)).toBe(-30);
    expect(envelopeToDb(2)).toBe(0); // clamped
  });
});
