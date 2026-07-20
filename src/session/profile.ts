import type { Intent } from "../config/intents";
import type { KeyStore } from "./storage";

/** A pre/post mood check-in on a 1 (rough) .. 5 (settled) scale. Relief = before - after moving toward calm. */
export interface Checkin { before: number; after: number; t: number; }

/** Everything SENSE remembers locally about you. No account, no server — it lives in this browser only. */
export interface Profile {
  intentCounts: Partial<Record<Intent, number>>;
  lastIntent: Intent | null;
  checkins: Checkin[];
  sessions: number;
}

export const EMPTY_PROFILE: Profile = { intentCounts: {}, lastIntent: null, checkins: [], sessions: 0 };
const STORAGE_KEY = "sense.profile.v1";
const isIntent = (value: unknown): value is Intent => value === "focus" || value === "unwind" || value === "sleep" || value === "ground";

export function recordIntent(profile: Profile, intent: Intent): Profile {
  const intentCounts = { ...profile.intentCounts, [intent]: (profile.intentCounts[intent] ?? 0) + 1 };
  return { ...profile, intentCounts, lastIntent: intent };
}

export function recordSession(profile: Profile): Profile {
  return { ...profile, sessions: profile.sessions + 1 };
}

export function recordCheckin(profile: Profile, before: number, after: number, t: number): Profile {
  return { ...profile, checkins: [...profile.checkins, { before, after, t }].slice(-50) };
}

/** The intent picked most often, or null for a first-time user. */
export function favoriteIntent(profile: Profile): Intent | null {
  let best: Intent | null = null;
  let bestCount = 0;
  for (const [intent, count] of Object.entries(profile.intentCounts)) {
    if (isIntent(intent) && (count ?? 0) > bestCount) { best = intent; bestCount = count ?? 0; }
  }
  return best;
}

/** A sensible default intent for the hour of day when there is no history to lean on. */
export function timeOfDayIntent(hour: number): Intent {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h >= 22 || h < 6) return "sleep";
  if (h < 11) return "focus";
  if (h < 17) return "ground";
  return "unwind";
}

/** What to suggest on the landing: your favourite if you have one, otherwise the time-of-day default. */
export function suggestIntent(profile: Profile, hour: number): Intent {
  return favoriteIntent(profile) ?? timeOfDayIntent(hour);
}

/** Mean self-reported relief across past sessions (positive = you tended to end calmer), or null. */
export function averageRelief(profile: Profile): number | null {
  if (profile.checkins.length === 0) return null;
  const sum = profile.checkins.reduce((total, c) => total + (c.before - c.after), 0);
  return sum / profile.checkins.length;
}

function isCheckin(value: unknown): value is Checkin {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.before === "number" && typeof record.after === "number" && typeof record.t === "number";
}

/** Defensive: never trust stored JSON — rebuild a clean Profile, dropping anything malformed. */
export function normalizeProfile(value: unknown): Profile {
  if (!value || typeof value !== "object") return EMPTY_PROFILE;
  const record = value as Record<string, unknown>;
  const intentCounts: Partial<Record<Intent, number>> = {};
  if (record.intentCounts && typeof record.intentCounts === "object") {
    for (const [key, count] of Object.entries(record.intentCounts as Record<string, unknown>)) {
      if (isIntent(key) && typeof count === "number" && Number.isFinite(count) && count > 0) intentCounts[key] = count;
    }
  }
  const checkins = Array.isArray(record.checkins) ? record.checkins.filter(isCheckin).slice(-50) : [];
  return {
    intentCounts,
    lastIntent: isIntent(record.lastIntent) ? record.lastIntent : null,
    checkins,
    sessions: typeof record.sessions === "number" && Number.isFinite(record.sessions) ? record.sessions : 0
  };
}

export function loadProfile(store: KeyStore): Profile {
  try {
    const raw = store.getItem(STORAGE_KEY);
    return raw ? normalizeProfile(JSON.parse(raw)) : EMPTY_PROFILE;
  } catch {
    return EMPTY_PROFILE;
  }
}

export function saveProfile(store: KeyStore, profile: Profile): void {
  try { store.setItem(STORAGE_KEY, JSON.stringify(profile)); } catch { /* storage full or blocked; personalization is best-effort */ }
}
