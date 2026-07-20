import { describe, expect, it } from "vitest";
import type { SceneSpec } from "../config/schema";
import { decodeScene, encodeScene, sceneFromHash, sceneShareUrl } from "./share";

const scene = (over: Partial<SceneSpec> = {}): SceneSpec => ({
  schema_version: "1.0.0", seq: 7, mood: { valence: 0.4, arousal: -0.3 },
  music: { key: "E_minor", bpm: 68, density: 0.4, brightness: 0.6 },
  light: { hue: 210, sat: 0.5, breathe_rate: 0.18 }, haptic: { pattern: "breath", intensity: 0.4, sync: "transport" },
  spatial: { pan_bias: 0.1, width: 0.7 }, confidence: 0.9, abstain: false, reason: "x", ...over
});

describe("shareable scenes", () => {
  it("round-trips a scene through an encode/decode cycle", () => {
    const decoded = decodeScene(encodeScene(scene()));
    expect(decoded).not.toBeNull();
    expect(decoded?.music.key).toBe("E_minor");
    expect(decoded?.mood.valence).toBeCloseTo(0.4);
    expect(decoded?.light.hue).toBe(210);
  });

  it("hardens a tampered scene through the guardrail validators", () => {
    // A malicious/corrupt payload with out-of-range and invalid enum values.
    const evil = btoa(JSON.stringify({ music: { key: "H_flat", bpm: 9999, density: 5, brightness: -3 }, light: { hue: 900, sat: 2, breathe_rate: 99 }, mood: { valence: 50, arousal: -50 } }))
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const decoded = decodeScene(evil);
    expect(decoded).not.toBeNull();
    expect(decoded?.music.key).toBe("C_major"); // invalid enum snapped
    expect(decoded?.music.bpm).toBeLessThanOrEqual(110); // clamped to range
    expect(decoded?.light.hue).toBeLessThanOrEqual(359);
    expect(decoded?.light.breathe_rate).toBeLessThanOrEqual(0.5); // safe flicker bound preserved
    expect(decoded?.mood.valence).toBeLessThanOrEqual(1);
  });

  it("returns null for junk tokens", () => {
    expect(decodeScene("!!!not-base64!!!")).toBeNull();
    expect(decodeScene(btoa("not json").replace(/=+$/, ""))).toBeNull();
  });

  it("builds and reads a share URL hash", () => {
    const url = sceneShareUrl(scene(), "https://sense.app/?x=1#old");
    expect(url.startsWith("https://sense.app/?x=1#scene=")).toBe(true);
    const back = sceneFromHash(new URL(url).hash);
    expect(back?.music.key).toBe("E_minor");
    expect(sceneFromHash("#nothing-here")).toBeNull();
  });
});
