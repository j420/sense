import { describe, expect, it } from "vitest";
import { EMPTY_PROFILE, averageRelief, favoriteIntent, loadProfile, normalizeProfile, recordCheckin, recordIntent, saveProfile, suggestIntent, timeOfDayIntent } from "./profile";
import type { KeyStore } from "./storage";

const memoryStore = (): KeyStore => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } }; };

describe("profile / personalization", () => {
  it("counts intent picks and surfaces a favourite", () => {
    let p = EMPTY_PROFILE;
    p = recordIntent(p, "sleep");
    p = recordIntent(p, "sleep");
    p = recordIntent(p, "focus");
    expect(p.intentCounts.sleep).toBe(2);
    expect(p.lastIntent).toBe("focus");
    expect(favoriteIntent(p)).toBe("sleep");
    expect(favoriteIntent(EMPTY_PROFILE)).toBeNull();
  });

  it("suggests the favourite when known, else the time of day", () => {
    expect(timeOfDayIntent(23)).toBe("sleep");
    expect(timeOfDayIntent(3)).toBe("sleep");
    expect(timeOfDayIntent(9)).toBe("focus");
    expect(timeOfDayIntent(14)).toBe("ground");
    expect(timeOfDayIntent(19)).toBe("unwind");
    expect(timeOfDayIntent(26)).toBe("sleep"); // wraps: 26 % 24 = hour 2 -> sleep
    expect(suggestIntent(EMPTY_PROFILE, 9)).toBe("focus"); // no history -> time of day
    expect(suggestIntent(recordIntent(EMPTY_PROFILE, "unwind"), 9)).toBe("unwind"); // history wins
  });

  it("tracks pre/post relief and averages it", () => {
    let p = EMPTY_PROFILE;
    expect(averageRelief(p)).toBeNull();
    p = recordCheckin(p, 4, 2, 1); // relief +2
    p = recordCheckin(p, 3, 2, 2); // relief +1
    expect(averageRelief(p)).toBe(1.5);
  });

  it("round-trips through storage and survives corrupt data", () => {
    const store = memoryStore();
    const p = recordCheckin(recordIntent(EMPTY_PROFILE, "ground"), 5, 3, 1);
    saveProfile(store, p);
    expect(loadProfile(store)).toEqual(p);
    store.setItem("sense.profile.v1", "{not json");
    expect(loadProfile(store)).toEqual(EMPTY_PROFILE);
  });

  it("normalizes away malformed fields", () => {
    const clean = normalizeProfile({ intentCounts: { sleep: 3, bogus: 9, focus: -1 }, lastIntent: "nope", checkins: [{ before: 4, after: 2, t: 1 }, "junk"], sessions: "x" });
    expect(clean.intentCounts).toEqual({ sleep: 3 });
    expect(clean.lastIntent).toBeNull();
    expect(clean.checkins).toHaveLength(1);
    expect(clean.sessions).toBe(0);
  });
});
