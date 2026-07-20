import { describe, expect, it } from "vitest";
import { CALM_BREATH, breathAt, cycleMs } from "./breathing";

describe("breathing pacer", () => {
  it("walks inhale -> hold -> exhale within one cycle", () => {
    expect(breathAt(0).phase).toBe("inhale");
    expect(breathAt(CALM_BREATH.inhaleMs + 500).phase).toBe("hold");
    expect(breathAt(CALM_BREATH.inhaleMs + CALM_BREATH.holdMs + 500).phase).toBe("exhale");
  });

  it("expands on the in-breath and empties on the out-breath", () => {
    expect(breathAt(0).scale).toBeCloseTo(0, 5); // start of inhale = emptied
    expect(breathAt(CALM_BREATH.inhaleMs).scale).toBeCloseTo(1, 5); // end of inhale = full
    const endExhale = breathAt(cycleMs(CALM_BREATH) - 1);
    expect(endExhale.phase).toBe("exhale");
    expect(endExhale.scale).toBeLessThan(0.05); // nearly emptied at the end of the out-breath
  });

  it("is periodic and safe for negative/large times", () => {
    const cycle = cycleMs(CALM_BREATH);
    expect(breathAt(cycle * 3).phase).toBe(breathAt(0).phase);
    expect(breathAt(-1).scale).toBeGreaterThanOrEqual(0);
    expect(breathAt(-1).scale).toBeLessThanOrEqual(1);
  });

  it("labels each phase for the on-screen cue", () => {
    expect(breathAt(0).label).toBe("Breathe in");
    expect(breathAt(CALM_BREATH.inhaleMs + 1).label).toBe("Hold");
    expect(breathAt(CALM_BREATH.inhaleMs + CALM_BREATH.holdMs + 1).label).toBe("Breathe out");
  });
});
