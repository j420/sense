import { describe, expect, it } from "vitest";
import type { SceneSpec } from "../config/schema";
import type { PerceptionDiagnostics } from "../perception/loop";
import { buildHudView } from "./transparencyHud";

const scene = (bpm: number, arousal = 0): SceneSpec => ({
  schema_version: "1.0.0", seq: 1, mood: { valence: 0, arousal },
  music: { key: "C_major", bpm, density: 0.5, brightness: 0.5 },
  light: { hue: 20, sat: 0.5, breathe_rate: 0.2 }, haptic: { pattern: "off", intensity: 0, sync: "free" },
  spatial: { pan_bias: 0, width: 0.5 }, confidence: 1, abstain: false, reason: "x"
});

const diag = (over: Partial<PerceptionDiagnostics>): PerceptionDiagnostics => ({
  state: "ACTIVE", reason: "active", tier: "luna", confidence: 0.8, applied: true, proposal: null, latencyMs: 5, ...over
});

describe("buildHudView", () => {
  it("reports MANUAL with no proposal when there is no diagnostics yet", () => {
    const view = buildHudView(null, scene(80), []);
    expect(view.state).toBe("MANUAL");
    expect(view.confidencePct).toBe(0);
    expect(view.rows.every((r) => r.proposed === "—" && !r.changed)).toBe(true);
    expect(view.rows.find((r) => r.label === "tempo")?.committed).toBe("80 bpm");
  });

  it("flags fields where the model's proposal differs from the committed scene", () => {
    const view = buildHudView(diag({ proposal: scene(100, 0.6), confidence: 0.9 }), scene(80, 0.1), []);
    expect(view.state).toBe("ACTIVE");
    expect(view.confidencePct).toBe(90);
    const tempo = view.rows.find((r) => r.label === "tempo");
    expect(tempo).toMatchObject({ proposed: "100 bpm", committed: "80 bpm", changed: true });
    const brightness = view.rows.find((r) => r.label === "brightness");
    expect(brightness?.changed).toBe(false); // identical in both -> not flagged
  });

  it("passes through HOLD state, low confidence, and guardrail notes", () => {
    const view = buildHudView(diag({ state: "HOLD", reason: "model abstained", confidence: 0.2, applied: false, proposal: null }), scene(80), ["proposal abstained; retained committed target"]);
    expect(view.state).toBe("HOLD");
    expect(view.confidencePct).toBe(20);
    expect(view.applied).toBe(false);
    expect(view.notes).toContain("proposal abstained; retained committed target");
    expect(view.rows.every((r) => r.proposed === "—")).toBe(true); // no proposal on HOLD
  });

  it("clamps out-of-range confidence into a 0-100 percentage", () => {
    expect(buildHudView(diag({ confidence: 1.5 }), scene(80), []).confidencePct).toBe(100);
    expect(buildHudView(diag({ confidence: -0.5 }), scene(80), []).confidencePct).toBe(0);
  });
});
