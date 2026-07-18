export type Key =
  | "C_major"
  | "C_minor"
  | "C_sharp_major"
  | "C_sharp_minor"
  | "D_major"
  | "D_minor"
  | "D_sharp_major"
  | "D_sharp_minor"
  | "E_major"
  | "E_minor"
  | "F_major"
  | "F_minor"
  | "F_sharp_major"
  | "F_sharp_minor"
  | "G_major"
  | "G_minor"
  | "G_sharp_major"
  | "G_sharp_minor"
  | "A_major"
  | "A_minor"
  | "A_sharp_major"
  | "A_sharp_minor"
  | "B_major"
  | "B_minor";

export interface SceneSpec {
  schema_version: string;
  seq: number;
  mood: { valence: number; arousal: number };
  music: { key: Key; bpm: number; density: number; brightness: number };
  light: { hue: number; sat: number; breathe_rate: number };
  haptic: {
    pattern: "off" | "breath" | "pulse" | "heartbeat" | "shimmer";
    intensity: number;
    sync: "transport" | "free";
  };
  spatial: { pan_bias: number; width: number };
  confidence: number;
  abstain: boolean;
  reason: string;
}

export interface SensorSnapshot {
  readonly capturedAt: number;
}

export const SCHEMA_VERSION = "1.0.0";

/**
 * Guardrails must clamp these bounds. Structured Outputs strict mode does NOT enforce them.
 */
export const RANGES = {
  seq: { min: 0, max: Number.MAX_SAFE_INTEGER },
  mood: {
    valence: { min: -1, max: 1 },
    arousal: { min: -1, max: 1 }
  },
  music: {
    bpm: { min: 50, max: 110 },
    density: { min: 0, max: 1 },
    brightness: { min: 0, max: 1 }
  },
  light: {
    hue: { min: 0, max: 359 },
    sat: { min: 0, max: 1 },
    breathe_rate: { min: 0, max: 0.5 }
  },
  haptic: {
    intensity: { min: 0, max: 1 }
  },
  spatial: {
    pan_bias: { min: -1, max: 1 },
    width: { min: 0, max: 1 }
  },
  confidence: { min: 0, max: 1 }
} as const;

const KEYS = [
  "C_major", "C_minor", "C_sharp_major", "C_sharp_minor", "D_major", "D_minor",
  "D_sharp_major", "D_sharp_minor", "E_major", "E_minor", "F_major", "F_minor",
  "F_sharp_major", "F_sharp_minor", "G_major", "G_minor", "G_sharp_major", "G_sharp_minor",
  "A_major", "A_minor", "A_sharp_major", "A_sharp_minor", "B_major", "B_minor"
] as const satisfies readonly Key[];

const NUMBER = { type: "number" } as const;

/** Runtime Structured Outputs payload. Numeric bounds are deliberately absent; see RANGES. */
export const SCENE_JSON_SCHEMA = {
  name: "scene_spec",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: [
      "schema_version", "seq", "mood", "music", "light", "haptic", "spatial", "confidence", "abstain", "reason"
    ],
    properties: {
      schema_version: { type: "string" },
      seq: { type: "integer" },
      mood: {
        type: "object",
        additionalProperties: false,
        required: ["valence", "arousal"],
        properties: { valence: NUMBER, arousal: NUMBER }
      },
      music: {
        type: "object",
        additionalProperties: false,
        required: ["key", "bpm", "density", "brightness"],
        properties: {
          key: { type: "string", enum: KEYS },
          bpm: NUMBER,
          density: NUMBER,
          brightness: NUMBER
        }
      },
      light: {
        type: "object",
        additionalProperties: false,
        required: ["hue", "sat", "breathe_rate"],
        properties: { hue: NUMBER, sat: NUMBER, breathe_rate: NUMBER }
      },
      haptic: {
        type: "object",
        additionalProperties: false,
        required: ["pattern", "intensity", "sync"],
        properties: {
          pattern: { type: "string", enum: ["off", "breath", "pulse", "heartbeat", "shimmer"] },
          intensity: NUMBER,
          sync: { type: "string", enum: ["transport", "free"] }
        }
      },
      spatial: {
        type: "object",
        additionalProperties: false,
        required: ["pan_bias", "width"],
        properties: { pan_bias: NUMBER, width: NUMBER }
      },
      confidence: NUMBER,
      abstain: { type: "boolean" },
      reason: { type: "string", maxLength: 160 }
    }
  }
} as const;
