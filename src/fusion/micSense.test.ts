import { describe, expect, it } from "vitest";
import { loudnessLabel, loudnessLevel } from "./micSense";

describe("ambient loudness sense", () => {
  it("maps RMS to a monotonic 0..1 loudness with a floor", () => {
    expect(loudnessLevel(0)).toBe(0);
    expect(loudnessLevel(1e-9)).toBe(0); // below the floor -> silent
    expect(loudnessLevel(1)).toBe(1); // 0 dBFS -> max
    const quiet = loudnessLevel(0.005);
    const loud = loudnessLevel(0.2);
    expect(loud).toBeGreaterThan(quiet);
    expect(quiet).toBeGreaterThanOrEqual(0);
    expect(loud).toBeLessThanOrEqual(1);
  });

  it("is robust to NaN / negative input", () => {
    expect(loudnessLevel(Number.NaN)).toBe(0);
    expect(loudnessLevel(-1)).toBe(0);
  });

  it("labels loudness bands for the model feature text", () => {
    expect(loudnessLabel(0.1)).toBe("quiet");
    expect(loudnessLabel(0.5)).toBe("moderate");
    expect(loudnessLabel(0.8)).toBe("loud");
  });
});
