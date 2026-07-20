/**
 * Optional guided breathing: a deterministic pacer that maps elapsed time to a breath phase and a
 * 0..1 scale used to drive an on-screen expanding/contracting cue. Purely presentational — it never
 * changes the SceneSpec; it just gives the human something to breathe with.
 */
export interface BreathPacer {
  readonly inhaleMs: number;
  readonly holdMs: number;
  readonly exhaleMs: number;
}

/** A relaxing extended-exhale pattern (calming; longer out-breath than in-breath). */
export const CALM_BREATH: BreathPacer = { inhaleMs: 4_000, holdMs: 1_000, exhaleMs: 6_000 };

export type BreathPhase = "inhale" | "hold" | "exhale";
export interface BreathState { phase: BreathPhase; progress: number; scale: number; label: string; }

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const smoothstep = (x: number): number => { const c = clamp01(x); return c * c * (3 - 2 * c); };

export function cycleMs(pacer: BreathPacer): number {
  return Math.max(1, pacer.inhaleMs + pacer.holdMs + pacer.exhaleMs);
}

/** The breath state at a moment: which phase, how far through it, and the cue scale (0 = emptied, 1 = full). */
export function breathAt(elapsedMs: number, pacer: BreathPacer = CALM_BREATH): BreathState {
  const cycle = cycleMs(pacer);
  const t = ((elapsedMs % cycle) + cycle) % cycle;
  if (t < pacer.inhaleMs) {
    const progress = pacer.inhaleMs <= 0 ? 1 : t / pacer.inhaleMs;
    return { phase: "inhale", progress, scale: smoothstep(progress), label: "Breathe in" };
  }
  if (t < pacer.inhaleMs + pacer.holdMs) {
    const progress = pacer.holdMs <= 0 ? 1 : (t - pacer.inhaleMs) / pacer.holdMs;
    return { phase: "hold", progress, scale: 1, label: "Hold" };
  }
  const progress = pacer.exhaleMs <= 0 ? 1 : (t - pacer.inhaleMs - pacer.holdMs) / pacer.exhaleMs;
  return { phase: "exhale", progress, scale: 1 - smoothstep(progress), label: "Breathe out" };
}
