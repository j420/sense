import { INTENTS, type Intent } from "../config/intents";

/** The home surface reflects where the session is: it morphs as the human chooses and as the engine reacts. */
export type HeroPhase = "idle" | "consent" | "manual" | "sensing" | "paused" | "ended";

export interface HeroState {
  phase: HeroPhase;
  intent: Intent | null;
  /** Live perception state while sensing; null when there is no model in the loop (idle/manual). */
  perception: "ACTIVE" | "HOLD" | null;
}

export interface HeroCopy { eyebrow: string; title: string; subline: string; }

const presetOf = (intent: Intent | null) => (intent ? INTENTS.find((item) => item.id === intent) ?? null : null);

/** Pure: the eyebrow / title / subline for the current phase, mode, intent, and perception state. */
export function heroCopy(state: HeroState): HeroCopy {
  const preset = presetOf(state.intent);
  switch (state.phase) {
    case "consent":
      return { eyebrow: "Choose your session", title: "SENSE", subline: "Sensing reads your surroundings and proposes a scene. Manual lets you shape the field yourself." };
    case "manual":
      return {
        eyebrow: preset ? `Manual · ${preset.label}` : "Manual session",
        title: preset ? preset.verb : "You're steering",
        subline: preset ? `${preset.blurb}. Adjust anything with Controls — it stays exactly where you put it.` : "Shape the field with Controls, or choose an intent to steer toward."
      };
    case "sensing":
      if (state.perception === "HOLD") {
        return { eyebrow: preset ? `Sensing · ${preset.label}` : "Sensing · Holding", title: "Holding your scene", subline: "The signal dipped — the engine keeps the last calm scene until it recovers." };
      }
      return {
        eyebrow: preset ? `Sensing · ${preset.label}` : "Sensing",
        title: preset ? preset.verb : "Reading the room",
        subline: "Proposing gently; the guardrails keep every change smooth, bounded, and yours to override."
      };
    case "paused":
      return { eyebrow: "Paused", title: "Held", subline: "Sensing is paused. Your current scene is held until you resume." };
    case "ended":
      return { eyebrow: "Sensory regulation", title: "SENSE", subline: "Session ended. Ready when you are." };
    case "idle":
    default:
      return { eyebrow: "Sensory regulation", title: "SENSE", subline: "A calm, adaptive field that responds to your environment while keeping you in control." };
  }
}

/** Pure: CSS accent + glow derived from the live scene hue/sat, so the whole UI recolors with the field. */
export function accentVars(hue: number, sat: number): { accent: string; glow: string } {
  const h = (((Number.isFinite(hue) ? Math.round(hue) : 0) % 360) + 360) % 360;
  const s = Math.round(Math.max(0.25, Math.min(1, Number.isFinite(sat) ? sat : 0.5)) * 100);
  return { accent: `hsl(${h} ${s}% 62%)`, glow: `hsl(${h} ${s}% 48%)` };
}
