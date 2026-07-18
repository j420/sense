import type { SceneSpec } from "../config/schema";

interface TransportClock { seconds: number; bpm?: { value: number } }
type VibrationPattern = number | number[];

function vibrationFor(pattern: SceneSpec["haptic"]["pattern"], intensity: number): VibrationPattern {
  const pulse = Math.round(18 + 90 * Math.max(0, Math.min(1, intensity)));
  switch (pattern) {
    case "heartbeat": return [pulse, 80, pulse];
    case "breath": return [pulse, 90, pulse * 2];
    case "shimmer": return [pulse, 45, pulse, 45, pulse];
    case "pulse": return pulse;
    case "off": return 0;
  }
}

export class Haptics {
  private lastSignature = "";
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly getTransport: () => TransportClock) {}

  update(spec: Readonly<SceneSpec>): void {
    if (!this.supported()) return;
    const signature = `${spec.haptic.pattern}:${spec.haptic.intensity}:${spec.haptic.sync}`;
    if (signature === this.lastSignature) return;
    this.stopTimer();
    this.lastSignature = signature;
    if (spec.haptic.pattern === "off") { navigator.vibrate(0); return; }
    this.vibrate(spec);
  }

  stop(): void {
    this.stopTimer(); this.lastSignature = "";
    if (this.supported()) navigator.vibrate(0);
  }

  private vibrate(spec: Readonly<SceneSpec>): void {
    if (!this.supported() || spec.haptic.pattern === "off") return;
    navigator.vibrate(vibrationFor(spec.haptic.pattern, spec.haptic.intensity));
    const interval = spec.haptic.sync === "transport" ? this.nextTransportInterval() : 1_200;
    this.timer = setTimeout(() => this.vibrate(spec), interval);
  }

  /** Re-derives the next beat from the transport clock every cycle; it never accumulates drift. */
  private nextTransportInterval(): number {
    const transport = this.getTransport();
    const bpm = transport.bpm?.value ?? 60;
    const beatMs = 60_000 / Math.max(1, bpm);
    const phase = ((transport.seconds * 1_000) % beatMs + beatMs) % beatMs;
    return Math.max(16, Math.round(beatMs - phase));
  }

  private stopTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private supported(): boolean {
    return typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
  }
}

export function triggerHaptics(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.vibrate === "function" ? navigator.vibrate(20) : false;
}
