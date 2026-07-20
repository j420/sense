import { describe, expect, it } from "vitest";
import { RANGES } from "../config/schema";
import { MAX_SAFE_FLICKER_HZ, auditScene, clampFlickerHz, isPhotosensitiveSafe, schemaFlickerIsSafe } from "./safety";

const scene = (breathe_rate: number) => ({
  schema_version: "1.0.0", seq: 1, mood: { valence: 0, arousal: 0 },
  music: { key: "C_major" as const, bpm: 80, density: 0.5, brightness: 0.5 },
  light: { hue: 0, sat: 0.5, breathe_rate }, haptic: { pattern: "off" as const, intensity: 0, sync: "free" as const },
  spatial: { pan_bias: 0, width: 0.5 }, confidence: 1, abstain: false, reason: "t"
});

describe("safety guarantees", () => {
  it("keeps the visual pulse below the photosensitive-seizure band by construction", () => {
    // The safety bound is itself below the ~3 Hz general-population flashing threshold.
    expect(MAX_SAFE_FLICKER_HZ).toBeLessThan(3);
    // And the SceneSpec schema can NEVER emit a rate above the safety bound — this is the real guarantee.
    expect(schemaFlickerIsSafe()).toBe(true);
    expect(RANGES.light.breathe_rate.max).toBeLessThanOrEqual(MAX_SAFE_FLICKER_HZ);
  });

  it("clamps and classifies flicker rates defensively", () => {
    expect(clampFlickerHz(99)).toBe(MAX_SAFE_FLICKER_HZ);
    expect(clampFlickerHz(-1)).toBe(0);
    expect(clampFlickerHz(Number.NaN)).toBe(0);
    expect(isPhotosensitiveSafe(0.5)).toBe(true);
    expect(isPhotosensitiveSafe(5)).toBe(false);
  });

  it("audits a committed scene and reports any breach", () => {
    expect(auditScene(scene(0.2)).safe).toBe(true);
    const bad = auditScene(scene(9));
    expect(bad.safe).toBe(false);
    expect(bad.issues[0]).toContain("photosensitivity");
  });
});
