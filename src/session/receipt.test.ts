import { describe, expect, it } from "vitest";
import type { SceneSpec } from "../config/schema";
import { buildReceipt, type ReceiptInput } from "./receipt";

const finalScene: SceneSpec = {
  schema_version: "1.0.0", seq: 5, mood: { valence: 0.2, arousal: -0.4 },
  music: { key: "C_major", bpm: 62, density: 0.3, brightness: 0.4 },
  light: { hue: 30, sat: 0.4, breathe_rate: 0.14 }, haptic: { pattern: "breath", intensity: 0.3, sync: "free" },
  spatial: { pan_bias: 0, width: 0.5 }, confidence: 0.8, abstain: false, reason: "ok"
};

const base = (over: Partial<ReceiptInput> = {}): ReceiptInput => ({
  durationMs: 12 * 60_000, intent: "unwind", sensed: true,
  history: [{ seq: 1, spec: finalScene, t: 1 }, { seq: 2, spec: finalScene, t: 2 }],
  overrides: 3, proposalsSeen: 10, proposalsHeld: 4, finalScene, ...over
});

describe("session receipt", () => {
  it("summarizes duration, mode, and the proposal accounting", () => {
    const { data, text } = buildReceipt(base());
    expect(data.durationMinutes).toBe(12);
    expect(data.mode).toBe("sensing");
    expect(data.proposalsAccepted).toBe(6); // 10 seen - 4 held
    expect(data.proposalsHeldByGuardrails).toBe(4);
    expect(data.humanOverrides).toBe(3);
    expect(text).toContain("session receipt");
    expect(text).toContain("held by guardrails");
  });

  it("records relief when a check-in is present and attests safety", () => {
    const withCheckin = buildReceipt(base({ checkin: { before: 4, after: 2 } }));
    expect(withCheckin.data.reliefDelta).toBe(2);
    expect(withCheckin.data.safe).toBe(true);
    expect(withCheckin.text).toContain("within photosensitivity");
    expect(buildReceipt(base()).data.reliefDelta).toBeNull();
  });

  it("flags an unsafe final scene", () => {
    const unsafe = buildReceipt(base({ finalScene: { ...finalScene, light: { ...finalScene.light, breathe_rate: 9 } } }));
    expect(unsafe.data.safe).toBe(false);
    expect(unsafe.text).toContain("photosensitivity");
  });
});
