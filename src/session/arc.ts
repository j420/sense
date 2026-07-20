/**
 * A session has a shape, not just a start. The arc is a render-layer presence envelope (0..1) that
 * eases the field in over an intro, holds it, and — for a timed session — tapers it back to silence.
 * It never touches the SceneSpec pipeline; it is applied as a global gain on audio, light, and haptics.
 */
export interface ArcConfig {
  readonly introMs: number;
  readonly outroMs: number;
  /** Total session length for a timed session (e.g. a sleep timer), or null for an open session. */
  readonly totalMs: number | null;
}

export const DEFAULT_ARC: ArcConfig = { introMs: 20_000, outroMs: 90_000, totalMs: null };

/** Preset timed sessions offered in the UI. */
export const SESSION_LENGTHS: readonly { label: string; ms: number | null }[] = [
  { label: "Open", ms: null },
  { label: "10 min", ms: 10 * 60_000 },
  { label: "20 min", ms: 20 * 60_000 },
  { label: "45 min", ms: 45 * 60_000 }
];

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const smoothstep = (x: number): number => { const c = clamp01(x); return c * c * (3 - 2 * c); };

/** Presence 0..1 for the current moment: ramps in over intro, holds, and eases out near a timed end. */
export function arcEnvelope(elapsedMs: number, config: ArcConfig = DEFAULT_ARC): number {
  const t = Math.max(0, elapsedMs);
  const rampIn = config.introMs <= 0 ? 1 : clamp01(t / config.introMs);
  let rampOut = 1;
  if (config.totalMs !== null) {
    const remaining = config.totalMs - t;
    if (remaining <= 0) rampOut = 0;
    else rampOut = config.outroMs <= 0 ? 1 : clamp01(remaining / config.outroMs);
  }
  return smoothstep(Math.min(rampIn, rampOut));
}

/** True once a timed session has run its full length (the caller then ends the session). */
export function isComplete(elapsedMs: number, config: ArcConfig): boolean {
  return config.totalMs !== null && elapsedMs >= config.totalMs;
}

/** Whole seconds remaining for a timed session, or null for an open session. */
export function remainingSeconds(elapsedMs: number, config: ArcConfig): number | null {
  if (config.totalMs === null) return null;
  return Math.max(0, Math.ceil((config.totalMs - Math.max(0, elapsedMs)) / 1_000));
}

/** Maps the presence envelope to a master gain in dB: full presence at 0 dB, silence at the floor. */
export function envelopeToDb(envelope: number, floorDb = -60): number {
  const e = clamp01(envelope);
  if (e >= 1) return 0;
  if (e <= 0) return floorDb;
  return floorDb * (1 - e);
}
