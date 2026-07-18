import type { SceneSpec } from "../config/schema";

export class LightField {
  private spec: Readonly<SceneSpec> | null = null;
  private frameId: number | null = null;
  private reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  update(spec: Readonly<SceneSpec>): void { this.spec = spec; }

  setReducedMotion(reduced: boolean): void { this.reducedMotion = reduced; }

  resize(width: number, height: number): void {
    this.canvas.width = Math.max(1, Math.floor(width));
    this.canvas.height = Math.max(1, Math.floor(height));
  }

  start(): void {
    if (this.frameId === null) this.frameId = requestAnimationFrame((time) => this.tick(time));
  }

  stop(): void {
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    this.frameId = null;
  }

  tick(time: number): void {
    this.frameId = null;
    const spec = this.spec;
    const context = this.canvas.getContext("2d");
    if (spec && context) {
      const rate = Math.max(0, Math.min(0.5, spec.light.breathe_rate));
      const brightness = this.reducedMotion ? 55 : 55 + 15 * Math.sin((time / 1_000) * rate * Math.PI * 2);
      context.fillStyle = `hsl(${spec.light.hue} ${spec.light.sat * 100}% ${brightness}%)`;
      context.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
    this.start();
  }
}

export function renderLightField(): void {}
