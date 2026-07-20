import { RANGES, type SceneSpec } from "../config/schema";

/**
 * Explicit, testable safety guarantees for a light- and sound-based regulation app.
 *
 * Photosensitivity: general-population guidance flags flashing above ~3 Hz as a seizure risk. The
 * light field's breathing frequency (Hz) is held well below that, and this module makes the bound a
 * first-class, enforced invariant rather than an implicit consequence of the schema range.
 *
 * Loudness: the audio graph terminates in a −1 dBFS limiter; MAX_OUTPUT_DBFS documents that ceiling.
 */
export const MAX_SAFE_FLICKER_HZ = 2.5;
export const MAX_OUTPUT_DBFS = -1;

/** Belt-and-suspenders clamp for any value used as a visual pulse frequency. */
export function clampFlickerHz(rate: number): number {
  if (!Number.isFinite(rate)) return 0;
  return Math.max(0, Math.min(MAX_SAFE_FLICKER_HZ, rate));
}

export function isPhotosensitiveSafe(rate: number): boolean {
  return Number.isFinite(rate) && rate >= 0 && rate <= MAX_SAFE_FLICKER_HZ;
}

/** The schema can never emit an unsafe flicker rate. Verified as an invariant test, not just asserted here. */
export function schemaFlickerIsSafe(): boolean {
  return RANGES.light.breathe_rate.max <= MAX_SAFE_FLICKER_HZ;
}

export interface SafetyReport { safe: boolean; issues: string[]; }

/** Audits a committed scene against the safety bounds for the session receipt. */
export function auditScene(spec: Readonly<SceneSpec>): SafetyReport {
  const issues: string[] = [];
  if (!isPhotosensitiveSafe(spec.light.breathe_rate)) issues.push(`breathe_rate ${spec.light.breathe_rate}Hz exceeds the ${MAX_SAFE_FLICKER_HZ}Hz photosensitivity bound`);
  return { safe: issues.length === 0, issues };
}
