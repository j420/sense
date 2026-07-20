import { describe, expect, it } from "vitest";
import type { SceneSpec } from "../config/schema";
import { Inspector } from "./inspector";
import { SpecStore } from "../state/specStore";

const scene: SceneSpec = {
  schema_version: "1.0.0", seq: 0, mood: { valence: 0, arousal: 0 }, music: { key: "C_major", bpm: 80, density: 0.5, brightness: 0.5 },
  light: { hue: 0, sat: 0.5, breathe_rate: 0.2 }, haptic: { pattern: "off", intensity: 0, sync: "free" }, spatial: { pan_bias: 0, width: 0.5 }, confidence: 0.9, abstain: false, reason: "test"
};

describe("Inspector", () => {
  it("mounts bounded editors and writes a changed slider through the store", () => {
    const root = document.createElement("div");
    const store = new SpecStore(scene);
    const inspector = new Inspector(root, store);
    inspector.mount();
    const bpm = root.querySelector<HTMLInputElement>('input[data-path="music.bpm"]');
    expect(bpm?.min).toBe("50");
    expect(bpm?.max).toBe("110");
    if (!bpm) throw new Error("BPM editor was not mounted.");
    bpm.value = "96";
    bpm.dispatchEvent(new Event("input"));
    // A human edit takes effect at the requested value rather than being rate-limited like a model proposal.
    expect(store.target.music.bpm).toBe(96);
  });

  it("does not overwrite a focused live editor", () => {
    const root = document.createElement("div");
    document.body.append(root);
    const inspector = new Inspector(root, new SpecStore(scene));
    inspector.mount();
    const bpm = root.querySelector<HTMLInputElement>('input[data-path="music.bpm"]');
    if (!bpm) throw new Error("BPM editor was not mounted.");
    bpm.focus();
    bpm.value = "103";
    inspector.update();
    expect(bpm.value).toBe("103");
    root.remove();
  });
});
