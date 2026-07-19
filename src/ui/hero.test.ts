import { describe, expect, it } from "vitest";
import { accentVars, heroCopy, type HeroState } from "./hero";

const state = (over: Partial<HeroState>): HeroState => ({ phase: "idle", intent: null, perception: null, ...over });

describe("heroCopy", () => {
  it("greets on idle and explains the fork on consent", () => {
    expect(heroCopy(state({ phase: "idle" })).title).toBe("SENSE");
    expect(heroCopy(state({ phase: "consent" })).eyebrow).toBe("Choose your session");
  });

  it("reflects the chosen intent in manual mode", () => {
    const copy = heroCopy(state({ phase: "manual", intent: "sleep" }));
    expect(copy.title).toBe("Drifting off");
    expect(copy.eyebrow).toBe("Manual · Sleep");
    expect(heroCopy(state({ phase: "manual", intent: null })).title).toBe("You're steering");
  });

  it("distinguishes active sensing from a HOLD", () => {
    const active = heroCopy(state({ phase: "sensing", intent: "focus", perception: "ACTIVE" }));
    expect(active.title).toBe("Finding focus");
    expect(active.eyebrow).toBe("Sensing · Focus");
    const hold = heroCopy(state({ phase: "sensing", intent: "focus", perception: "HOLD" }));
    expect(hold.title).toBe("Holding your scene");
  });

  it("has copy for paused and ended", () => {
    expect(heroCopy(state({ phase: "paused" })).title).toBe("Held");
    expect(heroCopy(state({ phase: "ended" })).subline).toContain("Ready when you are");
  });

  it("changes copy as the phase changes (the home page is not static)", () => {
    const titles = new Set(["idle", "consent", "manual", "sensing", "paused", "ended"].map((p) => heroCopy(state({ phase: p as HeroState["phase"] })).title));
    expect(titles.size).toBeGreaterThan(3);
  });
});

describe("accentVars", () => {
  it("maps hue/sat to an hsl accent and a darker glow", () => {
    expect(accentVars(210, 0.5)).toEqual({ accent: "hsl(210 50% 62%)", glow: "hsl(210 50% 48%)" });
  });

  it("wraps hue and floors saturation so the UI never goes fully grey or NaN", () => {
    expect(accentVars(370, 0.5).accent).toBe("hsl(10 50% 62%)");
    expect(accentVars(-10, 0.5).accent).toBe("hsl(350 50% 62%)");
    expect(accentVars(20, 0).accent).toBe("hsl(20 25% 62%)"); // saturation floored to 25%
    expect(accentVars(NaN, NaN).accent).toBe("hsl(0 50% 62%)");
  });
});
