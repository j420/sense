/** Single source of deterministic guardrail tunables. */
export interface GuardrailConfig {
  readonly rateLimit: {
    readonly bpm: number;
    readonly valence: number;
    readonly arousal: number;
    readonly hueDegrees: number;
    readonly density: number;
    readonly brightness: number;
    readonly width: number;
    readonly panBias: number;
  };
  readonly deadband: {
    readonly scalar: number;
    readonly hueDegrees: number;
  };
  readonly keyDwellSeconds: number;
  readonly keyConsistencyCount: number;
  readonly confidenceMinimum: number;
  readonly recoverCommitCount: number;
}

/**
 * Numeric rule bodies belong in the HUMAN-OWNED guardrail pipeline.
 * These values are configuration only; RANGES remains the clamp-bounds source.
 */
export const GUARDRAIL_CONFIG: GuardrailConfig = {
  rateLimit: {
    bpm: 4,
    valence: 0.15,
    arousal: 0.15,
    hueDegrees: 25,
    density: 0.12,
    brightness: 0.12,
    width: 0.12,
    panBias: 0.1
  },
  deadband: {
    scalar: 0.03,
    hueDegrees: 3
  },
  keyDwellSeconds: 12,
  keyConsistencyCount: 3,
  confidenceMinimum: 0.45,
  recoverCommitCount: 2
};
