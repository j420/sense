import { afterEach, describe, expect, it, vi } from "vitest";
import type { SceneSpec } from "../config/schema";
import { AbstentionMachine } from "../guardrails/abstention";
import { SpecStore } from "../state/specStore";
import { ManagedPerceptionLoop } from "./loop";
import type { PerceiveResult } from "./openaiClient";

const scene: SceneSpec = {
  schema_version: "1.0.0", seq: 1, mood: { valence: 0, arousal: 0 },
  music: { key: "C_major", bpm: 80, density: 0.5, brightness: 0.5 },
  light: { hue: 20, sat: 0.5, breathe_rate: 0.2 }, haptic: { pattern: "off", intensity: 0, sync: "free" },
  spatial: { pan_bias: 0, width: 0.5 }, confidence: 1, abstain: false, reason: "test"
};

describe("ManagedPerceptionLoop", () => {
  afterEach(() => vi.useRealTimers());

  it("keeps exactly one request in flight and schedules only after it settles", async () => {
    vi.useFakeTimers();
    let resolveRequest: ((value: { spec: SceneSpec; malformed: boolean; timedOut: boolean; aborted: boolean; rateLimited: boolean; tier: "luna" }) => void) | undefined;
    const perceive = vi.fn(() => new Promise<{ spec: SceneSpec; malformed: boolean; timedOut: boolean; aborted: boolean; rateLimited: boolean; tier: "luna" }>((resolve) => { resolveRequest = resolve; }));
    const loop = new ManagedPerceptionLoop({
      grab: { grab: () => ({ jpegBase64: "frame" }), grabLuma: () => new Float32Array([0.2, 0.7]), grabRgbMean: () => ({ r: 100, g: 110, b: 120 }) },
      fusion: { update: () => ({ motionEnergy: 0, lumaMean: 0.5, lumaVar: 0.04, hueMean: 10, satMean: 0.2, insufficient: false, insufficiencyReason: null }) },
      weather: { get: async () => null, toFeatureString: () => "weather: unknown" },
      client: { perceive }, store: new SpecStore(scene), abstention: new AbstentionMachine()
    });

    loop.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(perceive).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(perceive).toHaveBeenCalledOnce();

    resolveRequest?.({ spec: scene, malformed: false, timedOut: false, aborted: false, rateLimited: false, tier: "luna" });
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(perceive).toHaveBeenCalledTimes(2);
    loop.stop();
  });

  it("aborts an outstanding request when stopped", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const loop = new ManagedPerceptionLoop({
      grab: { grab: () => ({ jpegBase64: "frame" }), grabLuma: () => new Float32Array([0.2]), grabRgbMean: () => ({ r: 1, g: 1, b: 1 }) },
      fusion: { update: () => ({ motionEnergy: 0, lumaMean: 0.5, lumaVar: 0.04, hueMean: 10, satMean: 0.2, insufficient: false, insufficiencyReason: null }) },
      weather: { get: async () => null, toFeatureString: () => "weather: unknown" },
      client: { perceive: async (_frame, _features, _tier, requestSignal) => { signal = requestSignal; return new Promise(() => undefined); } },
      store: new SpecStore(scene), abstention: new AbstentionMachine()
    });
    loop.start();
    await vi.advanceTimersByTimeAsync(0);
    loop.stop();
    expect(signal?.aborted).toBe(true);
  });

  it("abandons a stale in-flight frame when the motion monitor spikes", async () => {
    vi.useFakeTimers();
    let updates = 0;
    let aborted = false;
    const perceive = vi.fn((_frame: string, _features: string, _tier: string, signal: AbortSignal) => new Promise<PerceiveResult>((resolve) => {
      signal.addEventListener("abort", () => { aborted = true; resolve({ malformed: false, timedOut: false, aborted: true, rateLimited: false, tier: "luna" }); });
    }));
    const loop = new ManagedPerceptionLoop({
      grab: { grab: () => ({ jpegBase64: "frame" }), grabLuma: () => new Float32Array([0.5]), grabRgbMean: () => ({ r: 100, g: 100, b: 100 }) },
      fusion: { update: () => ({ motionEnergy: updates++ === 0 ? 0 : 0.4, lumaMean: 0.5, lumaVar: 0.04, hueMean: 10, satMean: 0.2, insufficient: false, insufficiencyReason: null }) },
      weather: { get: async () => null, toFeatureString: () => "weather: unknown" }, client: { perceive }, store: new SpecStore(scene), abstention: new AbstentionMachine()
    });
    loop.start();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(250);
    expect(aborted).toBe(true);
    loop.stop();
  });

  it("backs off for ten seconds after a 429 result", async () => {
    vi.useFakeTimers();
    const perceive = vi.fn(async () => ({ malformed: false, timedOut: false, aborted: false, rateLimited: true, tier: "luna" as const }));
    const loop = new ManagedPerceptionLoop({
      grab: { grab: () => ({ jpegBase64: "frame" }), grabLuma: () => new Float32Array([0.5]), grabRgbMean: () => ({ r: 100, g: 100, b: 100 }) },
      fusion: { update: () => ({ motionEnergy: 0, lumaMean: 0.5, lumaVar: 0.04, hueMean: 10, satMean: 0.2, insufficient: false, insufficiencyReason: null }) },
      weather: { get: async () => null, toFeatureString: () => "weather: unknown" }, client: { perceive }, store: new SpecStore(scene), abstention: new AbstentionMachine()
    });
    loop.start();
    await vi.advanceTimersByTimeAsync(9_999);
    expect(perceive).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(perceive).toHaveBeenCalledTimes(2);
    loop.stop();
  });

  it("ignores a request that resolves after the loop was stopped", async () => {
    vi.useFakeTimers();
    let resolveRequest: ((value: PerceiveResult) => void) | undefined;
    const perceive = vi.fn(() => new Promise<PerceiveResult>((resolve) => { resolveRequest = resolve; }));
    const store = new SpecStore(scene);
    const loop = new ManagedPerceptionLoop({
      grab: { grab: () => ({ jpegBase64: "frame" }), grabLuma: () => new Float32Array([0.5]), grabRgbMean: () => ({ r: 100, g: 100, b: 100 }) },
      fusion: { update: () => ({ motionEnergy: 0, lumaMean: 0.5, lumaVar: 0.04, hueMean: 10, satMean: 0.2, insufficient: false, insufficiencyReason: null }) },
      weather: { get: async () => null, toFeatureString: () => "weather: unknown" }, client: { perceive }, store, abstention: new AbstentionMachine()
    });
    loop.start();
    await vi.advanceTimersByTimeAsync(0);
    loop.stop();
    // A stale success arriving after stop must not mutate the committed target for a session that ended.
    resolveRequest?.({ spec: { ...scene, music: { ...scene.music, bpm: 100 } }, malformed: false, timedOut: false, aborted: false, rateLimited: false, tier: "luna" });
    await Promise.resolve(); await Promise.resolve();
    expect(store.target.music.bpm).toBe(80);
  });

  it("holds without spending a request when local signal is insufficient", async () => {
    vi.useFakeTimers();
    const perceive = vi.fn();
    const statuses: string[] = [];
    const loop = new ManagedPerceptionLoop({
      grab: { grab: () => ({ jpegBase64: "frame" }), grabLuma: () => new Float32Array([0.01]), grabRgbMean: () => ({ r: 2, g: 2, b: 2 }) },
      fusion: { update: () => ({ motionEnergy: 0, lumaMean: 0.01, lumaVar: 0.0001, hueMean: 0, satMean: 0, insufficient: true, insufficiencyReason: "dark" }) },
      weather: { get: async () => null, toFeatureString: () => "weather: unknown" }, client: { perceive }, store: new SpecStore(scene), abstention: new AbstentionMachine(), onStatus: (m) => statuses.push(m)
    });
    loop.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(perceive).not.toHaveBeenCalled();
    expect(statuses.some((s) => s.startsWith("Holding scene"))).toBe(true);
    loop.stop();
  });

  it("times out a slow request and holds the committed target", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const perceive = vi.fn((_f: string, _ft: string, _t: string, requestSignal: AbortSignal) => new Promise<PerceiveResult>((resolve) => {
      signal = requestSignal;
      requestSignal.addEventListener("abort", () => resolve({ spec: { ...scene, music: { ...scene.music, bpm: 100 } }, malformed: false, timedOut: false, aborted: true, rateLimited: false, tier: "luna" }));
    }));
    const store = new SpecStore(scene);
    const loop = new ManagedPerceptionLoop({
      grab: { grab: () => ({ jpegBase64: "frame" }), grabLuma: () => new Float32Array([0.5]), grabRgbMean: () => ({ r: 100, g: 100, b: 100 }) },
      fusion: { update: () => ({ motionEnergy: 0, lumaMean: 0.5, lumaVar: 0.04, hueMean: 10, satMean: 0.2, insufficient: false, insufficiencyReason: null }) },
      weather: { get: async () => null, toFeatureString: () => "weather: unknown" }, client: { perceive }, store, abstention: new AbstentionMachine()
    });
    loop.start();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(2_500);
    expect(signal?.aborted).toBe(true);
    // A timed-out attempt must not move the target even though it resolved with a spec.
    expect(store.target.music.bpm).toBe(80);
    loop.stop();
  });

  it("escalates to the terra tier after a low-confidence (non-abstaining) commit", async () => {
    vi.useFakeTimers();
    const tiers: string[] = [];
    const perceive = vi.fn(async (_f: string, _ft: string, tier: string) => { tiers.push(tier); return { spec: { ...scene, confidence: 0.5 }, malformed: false, timedOut: false, aborted: false, rateLimited: false, tier: tier as "luna" | "terra" }; });
    const loop = new ManagedPerceptionLoop({
      grab: { grab: () => ({ jpegBase64: "frame" }), grabLuma: () => new Float32Array([0.5]), grabRgbMean: () => ({ r: 100, g: 100, b: 100 }) },
      fusion: { update: () => ({ motionEnergy: 0, lumaMean: 0.5, lumaVar: 0.04, hueMean: 10, satMean: 0.2, insufficient: false, insufficiencyReason: null }) },
      weather: { get: async () => null, toFeatureString: () => "weather: unknown" }, client: { perceive }, store: new SpecStore(scene), abstention: new AbstentionMachine()
    });
    loop.start();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(tiers[0]).toBe("luna");
    expect(tiers[1]).toBe("terra");
    loop.stop();
  });
});
