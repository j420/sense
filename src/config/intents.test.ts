import { describe, expect, it } from "vitest";
import type { SceneSpec } from "./schema";
import { INTENTS, INTENT_STRENGTH, biasToward, intentAnchor } from "./intents";

const scene = (): SceneSpec => ({
  schema_version: "1.0.0", seq: 1, mood: { valence: 0, arousal: 0 },
  music: { key: "C_major", bpm: 80, density: 0.5, brightness: 0.5 },
  light: { hue: 0, sat: 0.5, breathe_rate: 0.2 }, haptic: { pattern: "off", intensity: 0, sync: "free" },
  spatial: { pan_bias: 0, width: 0.5 }, confidence: 1, abstain: false, reason: "test"
});

describe("intent bias", () => {
  it("tilts continuous fields toward the anchor by exactly the strength fraction", () => {
    const biased = biasToward(scene(), { bpm: 60, arousal: -1 }, 0.5);
    expect(biased.music.bpm).toBe(70); // 80 -> halfway to 60
    expect(biased.mood.arousal).toBe(-0.5); // 0 -> halfway to -1
  });

  it("leaves unspecified fields and discrete choices untouched", () => {
    const base = scene();
    const biased = biasToward(base, { bpm: 60 }, 0.5);
    expect(biased.mood.valence).toBe(base.mood.valence);
    expect(biased.light.hue).toBe(base.light.hue);
    expect(biased.music.key).toBe(base.music.key);
    expect(biased.haptic.pattern).toBe(base.haptic.pattern);
    expect(biased.spatial).toEqual(base.spatial);
  });

  it("is a tilt, not a takeover: sleep pulls arousal down without pinning it", () => {
    const biased = biasToward(scene(), intentAnchor("sleep"), INTENT_STRENGTH);
    expect(biased.mood.arousal).toBeLessThan(0);
    expect(biased.mood.arousal).toBeGreaterThan(intentAnchor("sleep").arousal ?? -1); // not all the way to the anchor
    expect(biased.music.bpm).toBeGreaterThan(56);
    expect(biased.music.bpm).toBeLessThan(80);
  });

  it("clamps strength to [0,1]", () => {
    expect(biasToward(scene(), { bpm: 60 }, 2).music.bpm).toBe(60);
    expect(biasToward(scene(), { bpm: 60 }, -1).music.bpm).toBe(80);
  });

  it("exposes four distinct, well-formed presets", () => {
    expect(INTENTS).toHaveLength(4);
    expect(new Set(INTENTS.map((i) => i.id)).size).toBe(4);
    for (const preset of INTENTS) {
      expect(preset.label.length).toBeGreaterThan(0);
      expect(intentAnchor(preset.id)).toBe(preset.anchor);
    }
  });
});
