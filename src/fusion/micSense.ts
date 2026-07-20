/**
 * Opt-in ambient-loudness sense. For a sensory-regulation tool, how LOUD the room is matters as much
 * as how it looks — a loud, overwhelming space should pull toward denser masking and a dimmer field.
 * We only ever derive a single 0..1 loudness level from the mic; no audio is recorded, stored, or sent.
 */
export function loudnessLevel(rms: number): number {
  const safe = Number.isFinite(rms) && rms > 0 ? rms : 1e-5;
  const db = 20 * Math.log10(Math.max(1e-5, safe)); // ~ -100..0 dBFS
  const norm = (db + 60) / 60; // -60 dBFS -> 0, 0 dBFS -> 1
  return Math.max(0, Math.min(1, norm));
}

export function loudnessLabel(level: number): "quiet" | "moderate" | "loud" {
  return level < 0.34 ? "quiet" : level < 0.67 ? "moderate" : "loud";
}

export interface AmbientSense { level(): number; }

/** Wraps a mic stream in an AnalyserNode and exposes a smoothed 0..1 loudness. Fails closed on denial. */
export class MicSense implements AmbientSense {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private stream: MediaStream | null = null;
  private buffer = new Float32Array(2048);
  private smoothed = 0;

  async start(): Promise<boolean> {
    try {
      if (!navigator.mediaDevices || typeof AudioContext === "undefined") return false;
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      this.ctx = new AudioContext();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = this.buffer.length;
      this.source = this.ctx.createMediaStreamSource(this.stream);
      this.source.connect(this.analyser);
      return true;
    } catch {
      this.stop();
      return false;
    }
  }

  level(): number {
    if (!this.analyser) return this.smoothed;
    this.analyser.getFloatTimeDomainData(this.buffer);
    let sum = 0;
    for (const sample of this.buffer) sum += sample * sample;
    const rms = Math.sqrt(sum / this.buffer.length);
    const instant = loudnessLevel(rms);
    this.smoothed = 0.2 * instant + 0.8 * this.smoothed; // EMA so the model sees a steady level
    return this.smoothed;
  }

  stop(): void {
    this.source?.disconnect();
    this.stream?.getTracks().forEach((track) => track.stop());
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.analyser = null;
    this.source = null;
    this.stream = null;
  }
}
