import type { Intent } from "../config/intents";
import type { SceneSpec } from "../config/schema";
import type { SpecHistoryEntry } from "../state/specStore";
import { auditScene } from "./safety";

/**
 * A user-owned record of what happened this session: how long, the intent, how many model proposals
 * were accepted vs. held by the guardrails, how many times the human overrode, the self-reported
 * relief, and a safety attestation. This is the "you can audit exactly what the AI did" artifact.
 */
export interface ReceiptInput {
  durationMs: number;
  intent: Intent | null;
  sensed: boolean;
  history: readonly SpecHistoryEntry[];
  overrides: number;
  proposalsSeen: number;
  proposalsHeld: number;
  finalScene: Readonly<SceneSpec>;
  checkin?: { before: number; after: number };
}

export interface Receipt { text: string; data: Record<string, unknown>; }

const round1 = (value: number): number => Math.round(value * 10) / 10;

export function buildReceipt(input: ReceiptInput): Receipt {
  const safety = auditScene(input.finalScene);
  const relief = input.checkin ? input.checkin.before - input.checkin.after : null;
  const accepted = Math.max(0, input.proposalsSeen - input.proposalsHeld);
  const data: Record<string, unknown> = {
    durationMinutes: round1(input.durationMs / 60_000),
    mode: input.sensed ? "sensing" : "manual",
    intent: input.intent ?? "auto",
    commits: input.history.length,
    proposalsSeen: input.proposalsSeen,
    proposalsAccepted: accepted,
    proposalsHeldByGuardrails: input.proposalsHeld,
    humanOverrides: input.overrides,
    reliefDelta: relief,
    safe: safety.safe,
    safetyIssues: safety.issues,
    finalScene: input.finalScene
  };
  const lines = [
    "SENSE — session receipt",
    "the model proposes · deterministic rules dispose · you decide · the engine holds",
    "",
    `duration        ${data.durationMinutes} min (${input.sensed ? "sensing" : "manual"})`,
    `intent          ${data.intent}`,
    `committed scenes ${input.history.length}`,
    `proposals        ${input.proposalsSeen} seen · ${accepted} accepted · ${input.proposalsHeld} held by guardrails`,
    `your overrides   ${input.overrides}`,
    relief === null ? "relief          not recorded" : `relief          ${relief > 0 ? "+" : ""}${relief} (before ${input.checkin?.before} → after ${input.checkin?.after})`,
    `safety          ${safety.safe ? "within photosensitivity & loudness bounds" : safety.issues.join("; ")}`
  ];
  return { text: lines.join("\n"), data };
}
