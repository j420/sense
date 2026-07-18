import { GUARDRAIL_CONFIG, type GuardrailConfig } from "../config/guardrails.config";

export type AbState = "ACTIVE" | "HOLD";
export interface AbInput { abstain: boolean; confidence: number; malformed: boolean; timedOut: boolean; insufficient: boolean; }
export interface AbOutput { state: AbState; freezeTarget: boolean; recommendedIntervalMs: number; reason: string; }

/** Deterministic gate that preserves the last accepted target until model/local input recovers. */
export class AbstentionMachine {
  private stateValue: AbState = "ACTIVE";
  private goodCommits = 0;
  constructor(private readonly config: GuardrailConfig = GUARDRAIL_CONFIG) {}
  get state(): AbState { return this.stateValue; }

  step(input: AbInput, sceneStatic: boolean): AbOutput {
    const reason = this.holdReason(input);
    if (reason) {
      this.stateValue = "HOLD";
      this.goodCommits = 0;
      return this.holdOutput(reason, sceneStatic);
    }
    if (this.stateValue === "HOLD") {
      this.goodCommits += 1;
      if (this.goodCommits < this.config.recoverCommitCount) return this.holdOutput(`recovering (${this.goodCommits}/${this.config.recoverCommitCount})`, sceneStatic);
      this.stateValue = "ACTIVE";
      this.goodCommits = 0;
    }
    return { state: "ACTIVE", freezeTarget: false, recommendedIntervalMs: 1_000, reason: "active" };
  }

  private holdReason(input: AbInput): string | null {
    if (input.malformed) return "malformed or refused model output";
    if (input.timedOut) return "model request timed out";
    if (input.insufficient) return "insufficient local signal";
    if (input.abstain) return "model abstained";
    if (!Number.isFinite(input.confidence) || input.confidence < this.config.confidenceMinimum) return "low confidence";
    return null;
  }

  private holdOutput(reason: string, sceneStatic: boolean): AbOutput {
    return { state: "HOLD", freezeTarget: true, recommendedIntervalMs: sceneStatic ? 4_000 : 1_000, reason };
  }
}
