import { GUARDRAIL_CONFIG, type GuardrailConfig } from "../config/guardrails.config";

export type AbState = "ACTIVE" | "HOLD";

export interface AbInput {
  abstain: boolean;
  confidence: number;
  malformed: boolean;
  timedOut: boolean;
  insufficient: boolean;
}

export interface AbOutput {
  state: AbState;
  freezeTarget: boolean;
  recommendedIntervalMs: number;
  reason: string;
}

/**
 * HUMAN-OWNED state machine scaffold. It intentionally contains no transition logic.
 * Tier 2 must retain its last committed target whenever the future implementation freezes it.
 */
export class AbstentionMachine {
  private stateValue: AbState = "ACTIVE";

  constructor(private readonly config: GuardrailConfig = GUARDRAIL_CONFIG) {}

  get state(): AbState {
    return this.stateValue;
  }

  /** TODO(human): implement HOLD entry, frozen-target recovery, and static-scene back-off. */
  step(input: AbInput, sceneStatic: boolean): AbOutput {
    void input;
    void sceneStatic;
    void this.config;
    return {
      state: "ACTIVE",
      freezeTarget: false,
      recommendedIntervalMs: 1_000,
      reason: "TODO(human): abstention state machine is not implemented."
    };
  }
}
