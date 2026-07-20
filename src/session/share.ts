import { clampRanges, snapEnums, structuralValidate } from "../guardrails/guardrails";
import type { SceneSpec } from "../config/schema";

/**
 * Share a scene as a URL-safe token. Decoding routes the payload through the SAME untrusted-input
 * hardening as model output (structuralValidate → clamp → enum-snap), so a hand-crafted or corrupt
 * link can never inject an out-of-range or unsafe scene.
 */
function b64urlEncode(text: string): string {
  return btoa(unescape(encodeURIComponent(text))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDecode(token: string): string {
  const padded = token.replace(/-/g, "+").replace(/_/g, "/");
  return decodeURIComponent(escape(atob(padded)));
}

export function encodeScene(spec: Readonly<SceneSpec>): string {
  const minimal = { mood: spec.mood, music: spec.music, light: spec.light, haptic: spec.haptic, spatial: spec.spatial };
  return b64urlEncode(JSON.stringify(minimal));
}

export function decodeScene(token: string): SceneSpec | null {
  try {
    const parsed: unknown = JSON.parse(b64urlDecode(token));
    if (!parsed || typeof parsed !== "object") return null;
    return snapEnums(clampRanges(structuralValidate(parsed as SceneSpec)));
  } catch {
    return null;
  }
}

/** Full share URL for the current page + a scene token in the hash. */
export function sceneShareUrl(spec: Readonly<SceneSpec>, base: string): string {
  const origin = base.split("#")[0] ?? base;
  return `${origin}#scene=${encodeScene(spec)}`;
}

/** Pulls a scene token out of a location hash like "#scene=...". */
export function sceneFromHash(hash: string): SceneSpec | null {
  const match = /[#&]scene=([^&]+)/.exec(hash);
  return match && match[1] ? decodeScene(match[1]) : null;
}
