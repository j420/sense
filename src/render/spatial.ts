import type { SceneSpec } from "../config/schema";
import type { Compass } from "../fusion/compass";
export class SpatialRenderer { private panner: StereoPannerNode | null = null; constructor(private readonly ctx: AudioContext, private readonly compass: Compass) {} connectSource(node: AudioNode): AudioNode { this.panner=this.ctx.createStereoPanner(); this.panner.channelCountMode="explicit"; node.connect(this.panner); return this.panner; } update(spec: Readonly<SceneSpec>): void { const heading=this.compass.heading; const pan=heading===null?spec.spatial.pan_bias:Math.sin(heading*Math.PI/180); this.panner?.pan.linearRampToValueAtTime(pan,this.ctx.currentTime+0.2); } }
export function renderSpatial(): void {}
