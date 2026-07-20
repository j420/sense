import type { SceneSpec } from "../config/schema";

export class LightField {
  private spec: Readonly<SceneSpec> | null = null;
  private frameId: number | null = null;
  private level = 1;
  private reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  update(spec: Readonly<SceneSpec>): void { this.spec = spec; }

  setReducedMotion(reduced: boolean): void { this.reducedMotion = reduced; }

  /** Session presence 0..1 (the arc envelope): dims the whole field toward black as it eases out. */
  setLevel(level: number): void { this.level = Math.max(0, Math.min(1, level)); }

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
      const { width, height } = this.canvas;
      const rate = Math.max(0, Math.min(0.5, spec.light.breathe_rate));
      // 0..1 breathing phase; reduced motion freezes it at mid-breath so the field is calm and static.
      const phase = this.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin((time / 1_000) * rate * Math.PI * 2);
      const hue = spec.light.hue;
      const sat = Math.round(Math.max(0, Math.min(1, spec.light.sat)) * 100);
      const edgeSat = Math.round(sat * 0.6);
      const coreL = (40 + 26 * phase) * this.level;
      const edgeL = (8 + 6 * phase) * this.level;
      // Deep base wash, then a soft radial bloom that swells and recedes with the breath rate.
      context.fillStyle = `hsl(${hue} ${edgeSat}% ${edgeL}%)`;
      context.fillRect(0, 0, width, height);
      const cx = width / 2;
      const cy = height * 0.46;
      const radius = Math.max(width, height) * (0.55 + 0.08 * phase);
      const bloom = context.createRadialGradient(cx, cy, radius * 0.05, cx, cy, radius);
      bloom.addColorStop(0, `hsl(${hue} ${sat}% ${Math.round(coreL)}%)`);
      bloom.addColorStop(0.55, `hsl(${hue} ${sat}% ${Math.round((coreL + edgeL) / 2)}%)`);
      bloom.addColorStop(1, `hsl(${hue} ${edgeSat}% ${edgeL}%)`);
      context.fillStyle = bloom;
      context.fillRect(0, 0, width, height);
    }
    this.start();
  }
}

export function renderLightField(): void {}
