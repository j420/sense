import { describe, expect, it } from "vitest";
import type { SceneSpec } from "../config/schema";
import { Interpolator } from "./interpolate";
import { SpecStore } from "./specStore";

const scene = (bpm: number): SceneSpec => ({
  schema_version: "1.0.0", seq: 0, mood: { valence: 0, arousal: 0 },
  music: { key: "C_major", bpm, density: 0.5, brightness: 0.5 },
  light: { hue: 0, sat: 0.5, breathe_rate: 0.2 },
  haptic: { pattern: "off", intensity: 0, sync: "free" },
  spatial: { pan_bias: 0, width: 0.5 }, confidence: 1, abstain: false, reason: "test"
});

describe("SpecStore and Interpolator", () => {
  it("keeps pinned leaf fields when model proposals arrive", () => {
    const store = new SpecStore(scene(80));
    store.writeFromInspector({ music: { ...scene(96).music } }, { pin: true });
    store.applyProposal(scene(60));
    // A human pin holds the exact requested value (96); model smoothing must not rate-limit a human edit.
    expect(store.target.music.bpm).toBe(96);
  });
  it("decays an unpinned inspector nudge toward model control", () => {
    const store = new SpecStore(scene(80)); const interpolator = new Interpolator(store);
    store.applyProposal(scene(80)); store.writeFromInspector({ music: { ...scene(100).music } });
    const nudged = store.target.music.bpm; for (let i=0;i<8;i+=1) interpolator.tick(0);
    expect(store.target.music.bpm).toBeLessThan(nudged); expect(store.target.music.bpm).toBeCloseTo(80, 0);
  });
  it("moves current monotonically toward target and increments commit sequence", () => {
    const store = new SpecStore(scene(80)); const interpolator = new Interpolator(store); store.applyProposal(scene(100));
    interpolator.tick(500); const middle = store.current.music.bpm; interpolator.tick(500);
    expect(middle).toBeGreaterThan(80); expect(store.current.music.bpm).toBeGreaterThanOrEqual(middle); expect(store.seq).toBe(2);
  });
  it("bounds commit history", () => {
    const store = new SpecStore(scene(80)); const interpolator = new Interpolator(store);
    for (let i=0;i<70;i+=1) interpolator.tick(0);
    expect(store.history()).toHaveLength(64); expect(store.history()[0]?.seq).toBe(7);
  });
  it("applies a human key change immediately and holds a pinned key against model proposals", () => {
    const store = new SpecStore(scene(80)); const interpolator = new Interpolator(store);
    store.writeFromInspector({ music: { ...scene(80).music, key: "D_major" } }, { pin: true });
    expect(store.target.music.key).toBe("D_major"); // takes effect at once, not held behind dwell
    // The pin must survive a differing model proposal and an interpolator commit (exercises the pin path).
    store.applyProposal({ ...scene(80), music: { ...scene(80).music, key: "F_major" } });
    interpolator.tick(16);
    expect(store.target.music.key).toBe("D_major");
  });
  it("steers the target toward a declared intent while pins still win", () => {
    const store = new SpecStore(scene(80));
    store.setIntent("sleep");
    expect(store.target.music.bpm).toBeLessThan(80); // intent immediately tilts toward calm
    store.applyProposal({ ...scene(100), mood: { valence: 0, arousal: 0.8 } });
    expect(store.target.mood.arousal).toBeLessThan(0.8); // the model proposal is steered, not taken literally
    store.writeFromInspector({ light: { ...scene(80).light, hue: 200 } }, { pin: true });
    store.applyProposal(scene(60));
    expect(store.target.light.hue).toBe(200); // a pinned leaf survives the intent tilt
    expect(store.intent).toBe("sleep");
  });
});
