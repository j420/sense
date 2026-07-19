import { applyGuardrails, applyPins, clampRanges, snapEnums, structuralValidate, type PinSet } from "../guardrails/guardrails";
import type { SceneSpec } from "../config/schema";
import { INTENT_SELECT_STRENGTH, INTENT_STRENGTH, biasToward, intentAnchor, type Intent } from "../config/intents";
import { INTERPOLATOR_TOKEN } from "./interpolatorToken";

const HISTORY_LIMIT = 64;
const NUDGE_DECAY_PER_TICK = 0.85;

export interface SpecHistoryEntry { seq: number; spec: SceneSpec; t: number; }
export interface InspectorOptions { pin?: boolean; }

const initialSpec = (): SceneSpec => ({
  schema_version: "1.0.0", seq: 0,
  mood: { valence: 0, arousal: 0 },
  music: { key: "C_major", bpm: 80, density: 0.5, brightness: 0.5 },
  light: { hue: 0, sat: 0.5, breathe_rate: 0.2 },
  haptic: { pattern: "off", intensity: 0, sync: "free" },
  spatial: { pan_bias: 0, width: 0.5 }, confidence: 1, abstain: false, reason: "initial"
});

export class SpecStore {
  private currentValue: SceneSpec;
  private targetValue: SceneSpec;
  private modelTarget: SceneSpec;
  private readonly pinnedPaths = new Set<string>();
  private readonly entries: SpecHistoryEntry[] = [];
  private seqValue = 0;
  private nudgeTicks = 0;
  private intentValue: Intent | null = null;
  private lastNotes: string[] = [];

  constructor(initial: SceneSpec = initialSpec()) {
    this.currentValue = structuredClone(initial);
    this.targetValue = structuredClone(initial);
    this.modelTarget = structuredClone(initial);
  }

  get current(): Readonly<SceneSpec> { return this.currentValue; }
  get target(): Readonly<SceneSpec> { return this.targetValue; }
  get pins(): Readonly<PinSet> {
    const pins: Partial<SceneSpec> = {};
    for (const path of this.pinnedPaths) {
      const [group, leaf] = path.split(".");
      if (group && leaf && group in this.targetValue) {
        const key = group as keyof SceneSpec;
        const groupPins = (pins[key] ?? {}) as Record<string, unknown>;
        const source = this.targetValue[key] as Record<string, unknown>;
        pins[key] = { ...groupPins, [leaf]: source[leaf] } as never;
      } else if (group && group in this.targetValue) {
        const key = group as keyof SceneSpec;
        pins[key] = this.targetValue[key] as never;
      }
    }
    return pins;
  }
  get seq(): number { return this.seqValue; }
  get intent(): Intent | null { return this.intentValue; }
  /** Guardrail decisions from the most recent proposal (e.g. "proposal abstained; retained committed target"). */
  get notes(): ReadonlyArray<string> { return this.lastNotes; }

  applyProposal(proposal: SceneSpec): void {
    const guarded = applyGuardrails(this.currentValue, proposal, this.pins);
    this.lastNotes = guarded.notes;
    // The human's declared intent tilts where the guardrailed target settles; pins still win over the tilt.
    const steered = this.intentValue ? biasToward(guarded.target, intentAnchor(this.intentValue), INTENT_STRENGTH) : guarded.target;
    this.modelTarget = steered;
    this.targetValue = this.withPinnedLeaves(steered, this.targetValue);
  }

  /** Human-declared session goal. Immediately tilts the current target so it responds even in manual mode. */
  setIntent(intent: Intent | null): void {
    this.intentValue = intent;
    if (!intent) return;
    const steered = biasToward(this.targetValue, intentAnchor(intent), INTENT_SELECT_STRENGTH);
    this.targetValue = this.withPinnedLeaves(steered, this.targetValue);
    this.modelTarget = this.targetValue;
  }

  writeFromInspector(patch: Partial<SceneSpec>, options: InspectorOptions = {}): void {
    const candidate = mergeScene(this.targetValue, patch);
    // Human edits are intentional, not noisy model output. Validate/clamp/enum-snap and honor pins,
    // but bypass the model-smoothing stages (rate limit, hysteresis/dwell, deadband) so the human's
    // choice takes effect at once instead of being throttled/held like a model proposal. A discrete
    // key change lands immediately here; pin it to keep it, else it eases back toward model control.
    const sanitized = snapEnums(clampRanges(structuralValidate(candidate)));
    this.targetValue = applyPins(sanitized, this.pins);
    if (options.pin) {
      for (const path of changedPaths(patch)) this.pinnedPaths.add(path);
    } else {
      this.nudgeTicks = 8;
    }
  }

  setPin(path: string, pinned: boolean): void {
    if (pinned) this.pinnedPaths.add(path);
    else this.pinnedPaths.delete(path);
  }

  /** Called only by Interpolator with its opaque module capability. */
  _commitCurrent(next: SceneSpec, token: symbol): void {
    if (token !== INTERPOLATOR_TOKEN) throw new Error("Only Interpolator may commit current.");
    this.currentValue = next;
    this.seqValue += 1;
    this.entries.push({ seq: this.seqValue, spec: next, t: Date.now() });
    if (this.entries.length > HISTORY_LIMIT) this.entries.shift();
  }

  /** Called by Interpolator to let one-shot human nudges return to model control. */
  _decayNudge(): void {
    if (this.nudgeTicks <= 0) return;
    this.nudgeTicks -= 1;
    this.targetValue = blendScene(this.targetValue, this.withPinnedLeaves(this.modelTarget, this.targetValue), NUDGE_DECAY_PER_TICK);
  }

  history(): ReadonlyArray<SpecHistoryEntry> { return this.entries; }

  private withPinnedLeaves(model: SceneSpec, existing: SceneSpec): SceneSpec {
    let result = structuredClone(model);
    for (const path of this.pinnedPaths) result = setPath(result, path, getPath(existing, path));
    return result;
  }
}

function mergeScene(base: SceneSpec, patch: Partial<SceneSpec>): SceneSpec {
  return {
    ...base, ...patch,
    mood: { ...base.mood, ...patch.mood }, music: { ...base.music, ...patch.music },
    light: { ...base.light, ...patch.light }, haptic: { ...base.haptic, ...patch.haptic },
    spatial: { ...base.spatial, ...patch.spatial }
  };
}
function changedPaths(patch: Partial<SceneSpec>): string[] {
  const paths: string[] = [];
  for (const [key, value] of Object.entries(patch)) {
    if (value && typeof value === "object" && !Array.isArray(value)) for (const leaf of Object.keys(value)) paths.push(`${key}.${leaf}`);
    else paths.push(key);
  }
  return paths;
}
function getPath(scene: SceneSpec, path: string): unknown { return path.split(".").reduce<unknown>((value, key) => value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined, scene); }
function setPath(scene: SceneSpec, path: string, value: unknown): SceneSpec {
  const [group, leaf] = path.split(".");
  if (!group || !leaf || !(group in scene)) return scene;
  return { ...scene, [group]: { ...(scene[group as keyof SceneSpec] as object), [leaf]: value } } as SceneSpec;
}
function blendScene(from: SceneSpec, to: SceneSpec, amount: number): SceneSpec {
  const blend = (a: number, b: number): number => a + (b - a) * amount;
  return { ...to, mood: { valence: blend(from.mood.valence,to.mood.valence), arousal: blend(from.mood.arousal,to.mood.arousal) }, music: { ...to.music, bpm: blend(from.music.bpm,to.music.bpm), density: blend(from.music.density,to.music.density), brightness: blend(from.music.brightness,to.music.brightness) }, light: { ...to.light, hue: blend(from.light.hue,to.light.hue), sat: blend(from.light.sat,to.light.sat), breathe_rate: blend(from.light.breathe_rate,to.light.breathe_rate) }, haptic: { ...to.haptic, intensity: blend(from.haptic.intensity,to.haptic.intensity) }, spatial: { pan_bias: blend(from.spatial.pan_bias,to.spatial.pan_bias), width: blend(from.spatial.width,to.spatial.width) }, confidence: blend(from.confidence,to.confidence) };
}
