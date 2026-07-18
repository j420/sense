import { GUARDRAIL_CONFIG, type GuardrailConfig } from "../config/guardrails.config";
import { RANGES, SCHEMA_VERSION, type Key, type SceneSpec } from "../config/schema";

/** Values supplied by the human-control layer take precedence over model proposals. */
export type PinSet = Readonly<Partial<SceneSpec>>;

const KEYS: readonly Key[] = ["C_major", "C_minor", "C_sharp_major", "C_sharp_minor", "D_major", "D_minor", "D_sharp_major", "D_sharp_minor", "E_major", "E_minor", "F_major", "F_minor", "F_sharp_major", "F_sharp_minor", "G_major", "G_minor", "G_sharp_major", "G_sharp_minor", "A_major", "A_minor", "A_sharp_major", "A_sharp_minor", "B_major", "B_minor"];
const PATTERNS = ["off", "breath", "pulse", "heartbeat", "shimmer"] as const;
const SYNCS = ["transport", "free"] as const;

interface KeyCandidate { key: Key; firstSeenMs: number; count: number; }
let keyCandidate: KeyCandidate | undefined;

const fallback = (): SceneSpec => ({
  schema_version: SCHEMA_VERSION, seq: 0,
  mood: { valence: 0, arousal: 0 }, music: { key: "C_major", bpm: 80, density: 0.5, brightness: 0.5 },
  light: { hue: 0, sat: 0.5, breathe_rate: 0.2 }, haptic: { pattern: "off", intensity: 0, sync: "free" },
  spatial: { pan_bias: 0, width: 0.5 }, confidence: 0, abstain: true, reason: "invalid scene proposal"
});

const number = (value: unknown, defaultValue: number): number => typeof value === "number" && Number.isFinite(value) ? value : defaultValue;
const string = (value: unknown, defaultValue: string): string => typeof value === "string" ? value : defaultValue;
const record = (value: unknown): Record<string, unknown> => value !== null && typeof value === "object" ? value as Record<string, unknown> : {};
const clamp = (value: number, range: { min: number; max: number }): number => Math.min(range.max, Math.max(range.min, value));
const circularDelta = (from: number, to: number): number => ((to - from + 540) % 360) - 180;
const circularStep = (from: number, to: number, maximum: number): number => (from + Math.max(-maximum, Math.min(maximum, circularDelta(from, to))) + 360) % 360;

/**
 * Creates a complete, finite SceneSpec from untrusted structured-output data. The API type is
 * SceneSpec for callers, but model output is still runtime data and must be treated as unknown.
 */
export function structuralValidate(scene: SceneSpec): SceneSpec {
  const source = record(scene); const base = fallback();
  const mood = record(source.mood); const music = record(source.music); const light = record(source.light);
  const haptic = record(source.haptic); const spatial = record(source.spatial);
  return {
    schema_version: string(source.schema_version, base.schema_version), seq: Math.max(0, Math.trunc(number(source.seq, base.seq))),
    mood: { valence: number(mood.valence, base.mood.valence), arousal: number(mood.arousal, base.mood.arousal) },
    music: { key: string(music.key, base.music.key) as Key, bpm: number(music.bpm, base.music.bpm), density: number(music.density, base.music.density), brightness: number(music.brightness, base.music.brightness) },
    light: { hue: number(light.hue, base.light.hue), sat: number(light.sat, base.light.sat), breathe_rate: number(light.breathe_rate, base.light.breathe_rate) },
    haptic: { pattern: string(haptic.pattern, base.haptic.pattern) as SceneSpec["haptic"]["pattern"], intensity: number(haptic.intensity, base.haptic.intensity), sync: string(haptic.sync, base.haptic.sync) as SceneSpec["haptic"]["sync"] },
    spatial: { pan_bias: number(spatial.pan_bias, base.spatial.pan_bias), width: number(spatial.width, base.spatial.width) },
    confidence: number(source.confidence, base.confidence), abstain: typeof source.abstain === "boolean" ? source.abstain : base.abstain,
    reason: string(source.reason, base.reason).slice(0, 160)
  };
}

/** Structured Outputs strict mode does NOT enforce these numeric ranges. */
export function clampRanges(scene: SceneSpec, ranges = RANGES): SceneSpec {
  return { ...scene, seq: Math.trunc(clamp(scene.seq, ranges.seq)), mood: { valence: clamp(scene.mood.valence, ranges.mood.valence), arousal: clamp(scene.mood.arousal, ranges.mood.arousal) }, music: { ...scene.music, bpm: clamp(scene.music.bpm, ranges.music.bpm), density: clamp(scene.music.density, ranges.music.density), brightness: clamp(scene.music.brightness, ranges.music.brightness) }, light: { hue: clamp(scene.light.hue, ranges.light.hue), sat: clamp(scene.light.sat, ranges.light.sat), breathe_rate: clamp(scene.light.breathe_rate, ranges.light.breathe_rate) }, haptic: { ...scene.haptic, intensity: clamp(scene.haptic.intensity, ranges.haptic.intensity) }, spatial: { pan_bias: clamp(scene.spatial.pan_bias, ranges.spatial.pan_bias), width: clamp(scene.spatial.width, ranges.spatial.width) }, confidence: clamp(scene.confidence, ranges.confidence) };
}

/** Normalizes discrete values after runtime validation. */
export function snapEnums(scene: SceneSpec): SceneSpec {
  return { ...scene, music: { ...scene.music, key: KEYS.includes(scene.music.key) ? scene.music.key : "C_major" }, haptic: { ...scene.haptic, pattern: PATTERNS.includes(scene.haptic.pattern) ? scene.haptic.pattern : "off", sync: SYNCS.includes(scene.haptic.sync) ? scene.haptic.sync : "free" } };
}

/** An abstaining proposal must never move the committed target. */
export function abstainGate(previous: SceneSpec, proposal: SceneSpec): SceneSpec { return proposal.abstain ? previous : proposal; }

/** Limits continuous changes per accepted proposal, including shortest-arc hue movement. */
export function rateLimit(previous: SceneSpec, next: SceneSpec, config = GUARDRAIL_CONFIG): SceneSpec {
  const limit = (from: number, to: number, max: number): number => from + Math.max(-max, Math.min(max, to - from));
  return { ...next, mood: { valence: limit(previous.mood.valence, next.mood.valence, config.rateLimit.valence), arousal: limit(previous.mood.arousal, next.mood.arousal, config.rateLimit.arousal) }, music: { ...next.music, bpm: limit(previous.music.bpm, next.music.bpm, config.rateLimit.bpm), density: limit(previous.music.density, next.music.density, config.rateLimit.density), brightness: limit(previous.music.brightness, next.music.brightness, config.rateLimit.brightness) }, light: { ...next.light, hue: circularStep(previous.light.hue, next.light.hue, config.rateLimit.hueDegrees) }, spatial: { pan_bias: limit(previous.spatial.pan_bias, next.spatial.pan_bias, config.rateLimit.panBias), width: limit(previous.spatial.width, next.spatial.width, config.rateLimit.width) } };
}

/** Holds key changes until the same candidate has persisted for the configured dwell window. */
export function applyHysteresisDwell(previous: SceneSpec, next: SceneSpec, config = GUARDRAIL_CONFIG): SceneSpec {
  if (next.music.key === previous.music.key) { keyCandidate = undefined; return next; }
  const now = Date.now();
  if (!keyCandidate || keyCandidate.key !== next.music.key) keyCandidate = { key: next.music.key, firstSeenMs: now, count: 1 };
  else keyCandidate.count += 1;
  if (keyCandidate.count < config.keyConsistencyCount || now - keyCandidate.firstSeenMs < config.keyDwellSeconds * 1_000) return { ...next, music: { ...next.music, key: previous.music.key } };
  keyCandidate = undefined;
  return next;
}

/** Ignores imperceptibly small continuous changes to avoid renderer churn. */
export function applyDeadband(previous: SceneSpec, next: SceneSpec, config = GUARDRAIL_CONFIG): SceneSpec {
  const same = (from: number, to: number): number => Math.abs(to - from) < config.deadband.scalar ? from : to;
  return { ...next, mood: { valence: same(previous.mood.valence, next.mood.valence), arousal: same(previous.mood.arousal, next.mood.arousal) }, music: { ...next.music, bpm: same(previous.music.bpm, next.music.bpm), density: same(previous.music.density, next.music.density), brightness: same(previous.music.brightness, next.music.brightness) }, light: { ...next.light, hue: Math.abs(circularDelta(previous.light.hue, next.light.hue)) < config.deadband.hueDegrees ? previous.light.hue : next.light.hue, sat: same(previous.light.sat, next.light.sat), breathe_rate: same(previous.light.breathe_rate, next.light.breathe_rate) }, haptic: { ...next.haptic, intensity: same(previous.haptic.intensity, next.haptic.intensity) }, spatial: { pan_bias: same(previous.spatial.pan_bias, next.spatial.pan_bias), width: same(previous.spatial.width, next.spatial.width) }, confidence: same(previous.confidence, next.confidence) };
}

/** Applies human-provided values after all automatic rules. Nested groups are merged by leaf. */
export function applyPins(next: SceneSpec, pins: PinSet): SceneSpec {
  return { ...next, ...pins, mood: { ...next.mood, ...pins.mood }, music: { ...next.music, ...pins.music }, light: { ...next.light, ...pins.light }, haptic: { ...next.haptic, ...pins.haptic }, spatial: { ...next.spatial, ...pins.spatial } };
}

export function applyGuardrails(previous: SceneSpec, proposal: SceneSpec, pins: PinSet, config: GuardrailConfig = GUARDRAIL_CONFIG): { target: SceneSpec; notes: string[] } {
  const validated = structuralValidate(proposal);
  const clamped = clampRanges(validated);
  const enumSnapped = snapEnums(clamped);
  const abstained = abstainGate(previous, enumSnapped);
  const rateLimited = rateLimit(previous, abstained, config);
  const hysteresisApplied = applyHysteresisDwell(previous, rateLimited, config);
  const deadbanded = applyDeadband(previous, hysteresisApplied, config);
  return { target: applyPins(deadbanded, pins), notes: proposal.abstain ? ["proposal abstained; retained committed target"] : [] };
}
