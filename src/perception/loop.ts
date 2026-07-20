import type { SceneSpec } from "../config/schema";
import { loudnessLabel, type AmbientSense } from "../fusion/micSense";
import type { FusionFeatures } from "../fusion/sensorFusion";
import type { AbstentionMachine } from "../guardrails/abstention";
import type { SpecStore } from "../state/specStore";
import type { Telemetry } from "../telemetry/log";
import type { ModelTier, PerceiveResult } from "./openaiClient";
import type { Weather, WeatherTool } from "./weatherTool";

const BASE_INTERVAL_MS = 1_000;
const RATE_LIMIT_INTERVAL_MS = 10_000;
const COST_RUNAWAY_INTERVAL_MS = 15_000;
const REQUEST_TIMEOUT_MS = 2_500;
const WEATHER_TIMEOUT_MS = 1_000;
const MOTION_SAMPLE_MS = 250;
const STALE_REFRESH_INTERVAL_MS = 300;
const MOTION_SUPERSEDE = 0.28;
const TERRA_CONFIDENCE_THRESHOLD = 0.6;

export interface FrameSource { grab(): { jpegBase64: string }; grabLuma(): Float32Array; grabRgbMean(): { r: number; g: number; b: number }; }
export interface FusionSource { update(luma: Float32Array, rgbMean: { r: number; g: number; b: number }): FusionFeatures; }
/** Live view of one perception cycle for the transparency HUD: what the model proposed and what the engine did. */
export interface PerceptionDiagnostics {
  state: "ACTIVE" | "HOLD";
  reason: string;
  tier: ModelTier;
  confidence: number;
  applied: boolean;
  proposal: SceneSpec | null;
  latencyMs: number;
}
export interface PerceptionLoopDeps {
  grab: FrameSource;
  fusion: FusionSource;
  weather: Pick<WeatherTool, "get" | "toFeatureString">;
  client: { perceive(frameB64: string, featureText: string, tier: ModelTier, signal: AbortSignal): Promise<PerceiveResult> };
  store: SpecStore;
  abstention: AbstentionMachine;
  ambient?: AmbientSense;
  telemetry?: Telemetry;
  onStatus?(message: string): void;
  onDiagnostics?(diagnostics: PerceptionDiagnostics): void;
  onRunaway?(): void;
  tier?: ModelTier;
}
export interface PerceptionLoop { start(): void; stop(): void; }

/**
 * Owns the slow tier. It deliberately never awaits from the render tier and schedules
 * only after an attempt settles, keeping API concurrency and cost bounded to one request.
 */
export class ManagedPerceptionLoop implements PerceptionLoop {
  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private controller: AbortController | null = null;
  private timeout: ReturnType<typeof setTimeout> | null = null;
  private motionTimer: ReturnType<typeof setTimeout> | null = null;
  private tier: ModelTier;
  private staleRequest = false;
  private costConstrained = false;
  private epoch = 0;

  constructor(private readonly deps: PerceptionLoopDeps) {
    this.tier = deps.tier ?? "luna";
    deps.telemetry?.onRunaway(() => {
      if (this.costConstrained) return;
      this.costConstrained = true;
      this.tier = "luna";
      deps.onStatus?.("Cost safeguard active; using the efficient sensing tier less often.");
      deps.onRunaway?.();
    });
  }

  start(): void { if (!this.running) { this.running = true; this.epoch += 1; this.schedule(0, this.epoch); } }

  stop(): void {
    this.running = false;
    this.epoch += 1;
    this.clearTimers();
    this.controller?.abort();
    this.controller = null;
  }

  private clearTimers(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    if (this.timeout !== null) clearTimeout(this.timeout);
    if (this.motionTimer !== null) clearTimeout(this.motionTimer);
    this.timer = this.timeout = this.motionTimer = null;
  }

  private schedule(delay: number, epoch = this.epoch): void {
    if (!this.running) return;
    this.timer = setTimeout(() => { this.timer = null; if (this.running && epoch === this.epoch) void this.captureAndPerceive(epoch); }, delay);
  }

  private monitorMotion(controller: AbortController): void {
    this.motionTimer = setTimeout(() => {
      if (!this.running || controller.signal.aborted || this.controller !== controller) return;
      try {
        const features = this.deps.fusion.update(this.deps.grab.grabLuma(), this.deps.grab.grabRgbMean());
        if (features.motionEnergy >= MOTION_SUPERSEDE) {
          this.staleRequest = true;
          controller.abort();
          this.deps.onStatus?.("Environment changed; refreshing perception.");
          return;
        }
      } catch {
        // The next normal capture will route camera failures through its normal retry path.
      }
      this.monitorMotion(controller);
    }, MOTION_SAMPLE_MS);
  }

  private async captureAndPerceive(epoch: number): Promise<void> {
    if (!this.running || this.controller || epoch !== this.epoch) return;
    const startedAt = performance.now();
    let features: FusionFeatures | null = null;
    let didTimeout = false;
    let nextInterval = BASE_INTERVAL_MS;
    let controller: AbortController | null = null;
    try {
      const luma = this.deps.grab.grabLuma();
      features = this.deps.fusion.update(luma, this.deps.grab.grabRgbMean());
      if (features.insufficient) {
        const output = this.deps.abstention.step({ abstain: false, confidence: 0, malformed: false, timedOut: false, insufficient: true }, true);
        this.deps.onStatus?.(`Holding scene: ${output.reason}`);
        this.deps.onDiagnostics?.({ state: "HOLD", reason: output.reason, tier: this.tier, confidence: 0, applied: false, proposal: null, latencyMs: performance.now() - startedAt });
        nextInterval = output.recommendedIntervalMs || 4_000;
        return;
      }
      const frame = this.deps.grab.grab();
      const weather = await optionalWeather(this.deps.weather);
      if (!this.running || epoch !== this.epoch) return;
      controller = new AbortController();
      this.controller = controller;
      this.staleRequest = false;
      const activeController = controller;
      this.timeout = setTimeout(() => { didTimeout = true; activeController.abort(); }, REQUEST_TIMEOUT_MS);
      this.monitorMotion(controller);
      const ambient = this.deps.ambient ? this.deps.ambient.level() : null;
      const result = await this.deps.client.perceive(frame.jpegBase64, featureText(features, weather, this.deps.weather, ambient), this.tier, controller.signal);
      // The loop may have been stopped or re-started while awaiting; never mutate state for a stale attempt.
      if (!this.running || epoch !== this.epoch) return;
      const timedOut = didTimeout || result.timedOut;
      const stale = this.staleRequest;
      if (result.rateLimited) {
        nextInterval = RATE_LIMIT_INTERVAL_MS;
        this.deps.onStatus?.("Model is rate limited; retrying in a moment.");
        this.deps.onDiagnostics?.({ state: "HOLD", reason: "model rate limited", tier: this.tier, confidence: 0, applied: false, proposal: null, latencyMs: performance.now() - startedAt });
      } else if (!stale && features) {
        const output = this.deps.abstention.step({ abstain: result.spec?.abstain ?? false, confidence: result.spec?.confidence ?? 0, malformed: result.malformed, timedOut, insufficient: features.insufficient }, features.motionEnergy < 0.02);
        nextInterval = output.recommendedIntervalMs || BASE_INTERVAL_MS;
        let applied = false;
        if (result.spec && !result.malformed && !result.aborted && !timedOut && !output.freezeTarget) {
          this.deps.store.applyProposal(result.spec);
          applied = true;
          // Under the cost safeguard, stay on the efficient tier instead of escalating to the pricier one.
          this.tier = !this.costConstrained && result.spec.confidence < TERRA_CONFIDENCE_THRESHOLD && this.tier === "luna" ? "terra" : "luna";
        }
        this.deps.onStatus?.(output.freezeTarget ? `Holding scene: ${output.reason}` : "SENSE session is sensing.");
        this.deps.onDiagnostics?.({ state: output.state, reason: output.reason, tier: this.tier, confidence: result.spec?.confidence ?? 0, applied, proposal: result.spec ?? null, latencyMs: performance.now() - startedAt });
      } else if (stale) {
        nextInterval = STALE_REFRESH_INTERVAL_MS;
      }
      const event = { tier: result.tier, latencyMs: performance.now() - startedAt, aborted: result.aborted, timedOut, malformed: result.malformed || result.rateLimited, state: result.rateLimited ? "BACKOFF" : "ACTIVE" };
      this.deps.telemetry?.record(result.usage ? { ...event, usage: result.usage } : event);
    } catch {
      nextInterval = 4_000;
      this.deps.onStatus?.("Sensing paused; retrying shortly.");
    } finally {
      // Only tear down when this attempt still owns the controller: a lagging finalizer from a
      // superseded attempt must never clear a newer in-flight request's controller or timers.
      if (this.controller === controller) {
        if (this.timeout !== null) clearTimeout(this.timeout);
        if (this.motionTimer !== null) clearTimeout(this.motionTimer);
        this.timeout = this.motionTimer = null;
        this.controller = null;
      }
      if (this.costConstrained) nextInterval = Math.max(nextInterval, COST_RUNAWAY_INTERVAL_MS);
      if (this.running && epoch === this.epoch) this.schedule(nextInterval, epoch);
    }
  }
}

function featureText(features: FusionFeatures, weather: Weather | null, weatherTool: Pick<WeatherTool, "toFeatureString">, ambient: number | null): string {
  return [`motion_energy: ${features.motionEnergy.toFixed(3)}`, `luma_mean: ${features.lumaMean.toFixed(3)}`, `luma_variance: ${features.lumaVar.toFixed(4)}`, `hue_mean: ${features.hueMean}`, `saturation_mean: ${features.satMean.toFixed(3)}`, `signal: ${features.insufficient ? features.insufficiencyReason ?? "insufficient" : "adequate"}`, ambient !== null ? `ambient_sound: ${loudnessLabel(ambient)} (${ambient.toFixed(2)})` : "ambient_sound: unknown", weatherTool.toFeatureString(weather)].join("\n");
}
function optionalWeather(weather: Pick<WeatherTool, "get">): Promise<Weather | null> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), WEATHER_TIMEOUT_MS); });
  return Promise.race([weather.get().catch(() => null), timeout]).finally(() => clearTimeout(timer));
}
export function createPerceptionLoop(deps: PerceptionLoopDeps): PerceptionLoop { return new ManagedPerceptionLoop(deps); }
