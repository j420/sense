import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyDeadband, applyGuardrails, applyHysteresisDwell, clampRanges, rateLimit, snapEnums, structuralValidate } from "./guardrails";
import { GUARDRAIL_CONFIG } from "../config/guardrails.config";
import type { SceneSpec } from "../config/schema";

const scene = (): SceneSpec => ({ schema_version: "1.0.0", seq: 1, mood: { valence: 0, arousal: 0 }, music: { key: "C_major", bpm: 80, density: .5, brightness: .5 }, light: { hue: 350, sat: .5, breathe_rate: .2 }, haptic: { pattern: "off", intensity: 0, sync: "free" }, spatial: { pan_bias: 0, width: .5 }, confidence: 1, abstain: false, reason: "ok" });

describe("guardrail pipeline", () => {
  beforeEach(() => vi.useRealTimers());
  it("normalizes malformed runtime values and clamps every numeric bound", () => {
    const proposed = structuredClone(scene()) as SceneSpec;
    proposed.music.bpm = 999; proposed.mood.valence = -7; proposed.light.hue = 800; proposed.reason = "x".repeat(200);
    const result = clampRanges(structuralValidate(proposed));
    expect(result.music.bpm).toBe(110); expect(result.mood.valence).toBe(-1); expect(result.light.hue).toBe(359); expect(result.reason).toHaveLength(160);
  });
  it("snaps unsupported runtime enums", () => {
    const proposed = scene(); (proposed.music as { key: string }).key = "invalid"; (proposed.haptic as { pattern: string }).pattern = "buzz";
    expect(snapEnums(proposed).music.key).toBe("C_major"); expect(snapEnums(proposed).haptic.pattern).toBe("off");
  });
  it("limits scalar changes and takes hue by the shortest arc", () => {
    const previous = scene(); const next = scene(); next.music.bpm = 100; next.mood.valence = .8; next.light.hue = 10;
    const result = rateLimit(previous, next);
    expect(result.music.bpm).toBe(84); expect(result.mood.valence).toBe(.15); expect(result.light.hue).toBe(10);
  });
  it("holds key changes until three consistent proposals have dwelled for twelve seconds", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const previous = scene(); const candidate = scene(); candidate.music.key = "D_major";
    expect(applyHysteresisDwell(previous, candidate).music.key).toBe("C_major");
    vi.advanceTimersByTime(6_000); expect(applyHysteresisDwell(previous, candidate).music.key).toBe("C_major");
    vi.advanceTimersByTime(6_000); expect(applyHysteresisDwell(previous, candidate).music.key).toBe("D_major");
  });
  it("removes imperceptible deltas", () => {
    const previous = scene(); const next = scene(); next.mood.arousal = .02; next.light.hue = 352;
    const result = applyDeadband(previous, next);
    expect(result.mood.arousal).toBe(0); expect(result.light.hue).toBe(350);
  });
  it("retains target for abstention and applies human pins last", () => {
    const previous = scene(); const proposal = scene(); proposal.abstain = true; proposal.music.bpm = 100;
    const result = applyGuardrails(previous, proposal, { music: { ...previous.music, bpm: 90 } });
    expect(result.target.music.bpm).toBe(90); expect(result.notes).toContain("proposal abstained; retained committed target");
  });
  it("keeps every rate limit above its deadband so rate-limited steps still converge", () => {
    // Deadband runs after rate-limit against the same baseline; if a field's max step were <= its deadband,
    // every step would be cancelled and the field could never reach its target.
    const rl = GUARDRAIL_CONFIG.rateLimit;
    for (const step of [rl.bpm, rl.valence, rl.arousal, rl.density, rl.brightness, rl.width, rl.panBias]) {
      expect(step).toBeGreaterThan(GUARDRAIL_CONFIG.deadband.scalar);
    }
    expect(rl.hueDegrees).toBeGreaterThan(GUARDRAIL_CONFIG.deadband.hueDegrees);
  });
});
