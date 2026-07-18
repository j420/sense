import type { SceneSpec } from "../config/schema";
import { INTERPOLATOR_TOKEN } from "./interpolatorToken";
import { SpecStore } from "./specStore";

export class Interpolator {
  constructor(private readonly store: SpecStore) {}
  tick(dtMs: number): void {
    this.store._decayNudge();
    this.store._commitCurrent(interpolateScene(this.store.current, this.store.target, Math.min(1, dtMs / 1_000)), INTERPOLATOR_TOKEN);
  }
}
export function interpolateScene(from: Readonly<SceneSpec>, to: Readonly<SceneSpec>, progress: number): SceneSpec {
  const p = Math.max(0, Math.min(1, progress)); const n=(a:number,b:number)=>a+(b-a)*p;
  return { ...to, mood:{valence:n(from.mood.valence,to.mood.valence),arousal:n(from.mood.arousal,to.mood.arousal)}, music:{...to.music,bpm:n(from.music.bpm,to.music.bpm),density:n(from.music.density,to.music.density),brightness:n(from.music.brightness,to.music.brightness)}, light:{...to.light,hue:n(from.light.hue,to.light.hue),sat:n(from.light.sat,to.light.sat),breathe_rate:n(from.light.breathe_rate,to.light.breathe_rate)}, haptic:{...to.haptic,intensity:n(from.haptic.intensity,to.haptic.intensity)}, spatial:{pan_bias:n(from.spatial.pan_bias,to.spatial.pan_bias),width:n(from.spatial.width,to.spatial.width)}, confidence:n(from.confidence,to.confidence) };
}
