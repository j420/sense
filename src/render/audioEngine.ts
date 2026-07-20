import * as Tone from "tone";
import type { Key, SceneSpec } from "../config/schema";
import { envelopeToDb } from "../session/arc";
import type { SpatialRenderer } from "./spatial";

const KEY_ROOTS: Record<Key, string> = {
  C_major: "C", C_minor: "C", C_sharp_major: "C#", C_sharp_minor: "C#",
  D_major: "D", D_minor: "D", D_sharp_major: "D#", D_sharp_minor: "D#",
  E_major: "E", E_minor: "E", F_major: "F", F_minor: "F",
  F_sharp_major: "F#", F_sharp_minor: "F#", G_major: "G", G_minor: "G",
  G_sharp_major: "G#", G_sharp_minor: "G#", A_major: "A", A_minor: "A",
  A_sharp_major: "A#", A_sharp_minor: "A#", B_major: "B", B_minor: "B"
};

export interface AudioTargets {
  bpm: number;
  brightnessHz: number;
  density: number;
  key: Key;
  padDb: number;
  bassDb: number;
  moteDb: number;
}

/** Pure, bounded mapping so target values can be reviewed and tested without Web Audio. */
export function mapSceneToAudioTargets(spec: Readonly<SceneSpec>): AudioTargets {
  const brightness = Math.max(0, Math.min(1, spec.music.brightness));
  const density = Math.max(0, Math.min(1, spec.music.density));
  const arousal = Math.max(-1, Math.min(1, spec.mood.arousal));
  const valence = Math.max(-1, Math.min(1, spec.mood.valence));
  return {
    bpm: Math.max(50, Math.min(110, spec.music.bpm)),
    brightnessHz: 260 + brightness * 5_200 + Math.max(0, arousal) * 650,
    density: 0.08 + density * 0.78,
    key: spec.music.key,
    padDb: -22 + density * 10,
    bassDb: -30 + Math.max(0, arousal) * 8,
    moteDb: -34 + brightness * 10 + Math.max(0, valence) * 3
  };
}

/**
 * Ambient graph and deterministic SceneSpec-to-audio targets. Every continuous update uses
 * Tone ramps; only a key transition is discrete and it is committed on the next bar.
 */
export class AudioEngine {
  private filter: Tone.Filter | null = null;
  private limiter: Tone.Limiter | null = null;
  private master: Tone.Volume | null = null;
  private reverb: Tone.Reverb | null = null;
  private pad: Tone.PolySynth<Tone.Synth> | null = null;
  private bass: Tone.Synth | null = null;
  private motes: Tone.PolySynth<Tone.Synth> | null = null;
  private loops: Tone.Loop[] = [];
  private activeKey: Key = "C_major";
  private pendingKey: Key | null = null;
  private pendingKeyEvent: number | null = null;
  private muted = false;
  private sessionLevel = 1;

  async init(): Promise<void> {
    if (this.filter) return;
    this.filter = new Tone.Filter(1_200, "lowpass");
    this.limiter = new Tone.Limiter(-1);
    // Master volume sits inline after the limiter in BOTH the direct and the spatial routing, so
    // mute always attenuates the audible signal even when the spatial panner replaces the destination.
    this.master = new Tone.Volume(0);
    this.reverb = new Tone.Reverb({ decay: 3, wet: 0.25 });
    this.pad = new Tone.PolySynth({ voice: Tone.Synth, maxPolyphony: 6 });
    this.motes = new Tone.PolySynth({ voice: Tone.Synth, maxPolyphony: 6 });
    this.bass = new Tone.Synth({ envelope: { attack: 0.03, release: 1.5 } });

    this.pad.chain(this.filter, this.limiter, this.master, Tone.getDestination());
    this.motes.chain(this.reverb, this.filter);
    this.bass.chain(this.filter);

    this.loops = [
      new Tone.Loop((time) => this.pad?.triggerAttackRelease(this.note(4), "2n", time), "23n").start(0),
      new Tone.Loop((time) => this.motes?.triggerAttackRelease(this.note(5), "8n", time), "41n").start(0),
      new Tone.Loop((time) => this.bass?.triggerAttackRelease(this.note(2), "4n", time), "17n").start(0)
    ];
  }

  start(): void {
    Tone.getTransport().start();
  }

  /**
   * Routes the post-limiter signal through a room-pinned stereo panner. This deliberately
   * replaces, rather than duplicates, the default direct destination connection.
   */
  attachSpatial(renderer: SpatialRenderer): void {
    if (!this.master) return;
    this.master.disconnect();
    renderer.connectSource(this.master);
  }

  /** Mute acts on the always-inline master so it is honored in both the direct and spatial routings. */
  setMuted(muted: boolean): void {
    if (muted === this.muted) return;
    this.muted = muted;
    this.applyMaster(2);
  }

  /** Session presence 0..1 (the arc envelope): eases the whole field in and out via the master gain. */
  setSessionLevel(level: number): void {
    const clamped = Math.max(0, Math.min(1, level));
    if (Math.abs(clamped - this.sessionLevel) < 0.004) return;
    this.sessionLevel = clamped;
    this.applyMaster(0.25);
  }

  private applyMaster(ramp: number): void {
    this.master?.volume.rampTo(this.muted ? -80 : envelopeToDb(this.sessionLevel), ramp);
  }

  update(spec: Readonly<SceneSpec>): void {
    const targets = this.applyMapping(spec);
    if (!targets || !this.filter || !this.pad || !this.bass || !this.motes) return;

    Tone.getTransport().bpm.rampTo(targets.bpm, 3);
    this.filter.frequency.rampTo(targets.brightnessHz, 3);
    this.pad.volume.rampTo(targets.padDb, 3);
    this.bass.volume.rampTo(targets.bassDb, 3);
    this.motes.volume.rampTo(targets.moteDb, 3);
    for (const loop of this.loops) loop.probability = targets.density;

    if (targets.key === this.activeKey) {
      // Target returned to the active key before the bar fired: cancel the abandoned pending change.
      if (this.pendingKeyEvent !== null) {
        Tone.getTransport().clear(this.pendingKeyEvent);
        this.pendingKeyEvent = null;
        this.pendingKey = null;
      }
    } else if (targets.key !== this.pendingKey) {
      if (this.pendingKeyEvent !== null) Tone.getTransport().clear(this.pendingKeyEvent);
      const scheduledKey = targets.key;
      this.pendingKey = scheduledKey;
      this.pendingKeyEvent = Tone.getTransport().scheduleOnce(() => {
        if (this.pendingKey === scheduledKey) {
          this.activeKey = scheduledKey;
          this.pendingKey = null;
        }
        this.pendingKeyEvent = null;
      }, "@1m");
    }
  }

  /** Maps the clamped SceneSpec into conservative, click-free graph targets. */
  private applyMapping(spec: Readonly<SceneSpec>): AudioTargets {
    return mapSceneToAudioTargets(spec);
  }

  dispose(): void {
    if (this.pendingKeyEvent !== null) { Tone.getTransport().clear(this.pendingKeyEvent); this.pendingKeyEvent = null; }
    for (const loop of this.loops) loop.dispose();
    this.pad?.dispose(); this.motes?.dispose(); this.bass?.dispose(); this.reverb?.dispose();
    this.filter?.dispose(); this.limiter?.dispose(); this.master?.dispose();
    this.loops = []; this.filter = null; this.limiter = null; this.master = null; this.reverb = null;
    this.pad = null; this.motes = null; this.bass = null; this.pendingKey = null; this.activeKey = "C_major";
    this.muted = false; this.sessionLevel = 1;
  }

  private note(octave: number): string {
    return `${KEY_ROOTS[this.activeKey]}${octave}`;
  }
}

export function createAudioEngine(): { start(): Promise<void>; stop(): void } {
  const engine = new AudioEngine();
  return {
    start: async () => { await engine.init(); await Tone.start(); engine.start(); },
    stop: () => engine.dispose()
  };
}
