import * as Tone from "tone";
import type { SceneSpec } from "../config/schema";

export interface AudioTargets { bpm: number; brightness: number; density: number; key: string; }
export class AudioEngine {
  private filter: Tone.Filter | null = null; private limiter: Tone.Limiter | null = null; private reverb: Tone.Reverb | null = null;
  private pad: Tone.PolySynth<Tone.Synth> | null = null; private bass: Tone.Synth | null = null; private motes: Tone.PolySynth<Tone.Synth> | null = null;
  private loops: Tone.Loop[] = []; private activeKey: string | null = null;
  async init(): Promise<void> { if (this.filter) return; this.filter=new Tone.Filter(1200,"lowpass"); this.limiter=new Tone.Limiter(-1); this.reverb=new Tone.Reverb({decay:3,wet:0.25}); this.pad=new Tone.PolySynth(Tone.Synth); this.motes=new Tone.PolySynth(Tone.Synth); this.bass=new Tone.Synth(); this.pad.chain(this.filter,this.limiter,Tone.getDestination()); this.motes.chain(this.reverb,this.filter); this.bass.chain(this.filter); const transport=Tone.getTransport(); this.loops=[new Tone.Loop((time)=>this.pad?.triggerAttackRelease("C4","2n",time),"23n").start(0),new Tone.Loop((time)=>this.motes?.triggerAttackRelease("E5","8n",time),"41n").start(0),new Tone.Loop((time)=>this.bass?.triggerAttackRelease("C2","4n",time),"17n").start(0)]; void transport; }
  start(): void { Tone.getTransport().start(); }
  update(spec: Readonly<SceneSpec>): void { const targets=this.applyMapping(spec); if (!targets || !this.filter) return; Tone.getTransport().bpm.rampTo(targets.bpm,3); this.filter.frequency.rampTo(targets.brightness,3); for(const loop of this.loops) loop.probability=targets.density; if(targets.key!==this.activeKey){Tone.getTransport().scheduleOnce(()=>{this.activeKey=targets.key;},"@1m");} }
  /** TODO(human): map valence/arousal and scene values to synthesis targets. */
  private applyMapping(_spec: Readonly<SceneSpec>): AudioTargets | null { return null; }
  dispose(): void { for(const loop of this.loops) loop.dispose(); this.pad?.dispose(); this.motes?.dispose(); this.bass?.dispose(); this.reverb?.dispose(); this.filter?.dispose(); this.limiter?.dispose(); this.loops=[]; this.filter=null; }
}
export function createAudioEngine(): { start(): Promise<void>; stop(): void } { const engine=new AudioEngine(); return { start: async()=>{await engine.init(); await Tone.start(); engine.start();}, stop:()=>engine.dispose() }; }
