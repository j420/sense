import type { SceneSpec } from "./schema";

/**
 * Human-declared session goals. An intent is a HUMAN-OWNED steering signal: it biases the committed
 * target toward a calm anchor without touching the model, the guardrail pipeline, or the audio mapping.
 * The model still proposes and adapts; the human's intent just tilts where the engine settles.
 */
export type Intent = "focus" | "unwind" | "sleep" | "ground";

/** Only the continuous fields an intent steers; discrete choices (key, haptic pattern) stay with the model. */
export interface IntentAnchor {
  valence?: number;
  arousal?: number;
  bpm?: number;
  density?: number;
  brightness?: number;
  hue?: number;
  sat?: number;
  breathe_rate?: number;
  intensity?: number;
}

export interface IntentPreset {
  id: Intent;
  label: string;
  blurb: string;
  /** Present-tense hero headline for this goal, e.g. "Easing down". */
  verb: string;
  anchor: IntentAnchor;
}

/** Ongoing per-proposal tilt toward the anchor while sensing. A gentle steer, never a takeover. */
export const INTENT_STRENGTH = 0.35;
/** Strong one-shot tilt applied the moment a human picks an intent, so the choice reads decisively. */
export const INTENT_SELECT_STRENGTH = 0.8;

export const INTENTS: readonly IntentPreset[] = [
  { id: "focus", label: "Focus", blurb: "Alert but calm", verb: "Finding focus", anchor: { valence: 0.2, arousal: 0.1, bpm: 72, density: 0.35, brightness: 0.55, hue: 210, sat: 0.35, breathe_rate: 0.18, intensity: 0.15 } },
  { id: "unwind", label: "Unwind", blurb: "Ease down", verb: "Easing down", anchor: { valence: 0.3, arousal: -0.2, bpm: 64, density: 0.3, brightness: 0.4, hue: 30, sat: 0.4, breathe_rate: 0.14, intensity: 0.2 } },
  { id: "sleep", label: "Sleep", blurb: "Drift off", verb: "Drifting off", anchor: { valence: 0.1, arousal: -0.6, bpm: 56, density: 0.15, brightness: 0.2, hue: 20, sat: 0.3, breathe_rate: 0.08, intensity: 0.1 } },
  { id: "ground", label: "Ground", blurb: "Steady and present", verb: "Grounding", anchor: { valence: 0, arousal: -0.3, bpm: 60, density: 0.25, brightness: 0.35, hue: 140, sat: 0.45, breathe_rate: 0.12, intensity: 0.35 } }
];

export function intentAnchor(intent: Intent): IntentAnchor {
  const preset = INTENTS.find((item) => item.id === intent);
  return preset ? preset.anchor : {};
}

/** Blends the continuous fields of `base` toward `anchor` by `strength`; unspecified anchor fields are untouched. */
export function biasToward(base: SceneSpec, anchor: IntentAnchor, strength: number): SceneSpec {
  const s = Math.max(0, Math.min(1, strength));
  const blend = (from: number, to: number | undefined): number => (to === undefined ? from : from + (to - from) * s);
  return {
    ...base,
    mood: { valence: blend(base.mood.valence, anchor.valence), arousal: blend(base.mood.arousal, anchor.arousal) },
    music: { ...base.music, bpm: blend(base.music.bpm, anchor.bpm), density: blend(base.music.density, anchor.density), brightness: blend(base.music.brightness, anchor.brightness) },
    light: { hue: blend(base.light.hue, anchor.hue), sat: blend(base.light.sat, anchor.sat), breathe_rate: blend(base.light.breathe_rate, anchor.breathe_rate) },
    haptic: { ...base.haptic, intensity: blend(base.haptic.intensity, anchor.intensity) }
  };
}
