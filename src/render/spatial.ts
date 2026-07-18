import type { SceneSpec } from "../config/schema";
import type { Compass } from "../fusion/compass";

export interface ConnectableAudioSource {
  connect(destination: AudioNode): unknown;
}

const clampPan = (value: number): number => Math.max(-1, Math.min(1, value));

/** Rotation-pinned pan: heading is room-relative, while pan_bias remains the no-compass fallback. */
export function panFor(spec: Readonly<SceneSpec>, heading: number | null): number {
  if (heading === null) return clampPan(spec.spatial.pan_bias);
  const roomPan = Math.sin((heading * Math.PI) / 180) * spec.spatial.width;
  return clampPan(spec.spatial.pan_bias + roomPan);
}

export class SpatialRenderer {
  private panner: StereoPannerNode | null = null;

  constructor(private readonly ctx: AudioContext, private readonly compass: Compass) {}

  connectSource(node: AudioNode | ConnectableAudioSource): AudioNode {
    this.dispose();
    const panner = this.ctx.createStereoPanner();
    panner.channelCountMode = "explicit";
    node.connect(panner);
    panner.connect(this.ctx.destination);
    this.panner = panner;
    return panner;
  }

  update(spec: Readonly<SceneSpec>): void {
    const pan = panFor(spec, this.compass.heading);
    this.panner?.pan.linearRampToValueAtTime(pan, this.ctx.currentTime + 0.2);
  }

  dispose(): void {
    this.panner?.disconnect();
    this.panner = null;
  }
}

/** Legacy entry point retained for callers that only need feature detection. */
export function renderSpatial(): void {}
