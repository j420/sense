import { afterEach, describe, expect, it, vi } from "vitest";
import type { SceneSpec } from "../config/schema";
import { mapSceneToAudioTargets } from "./audioEngine";
import { Haptics } from "./haptics";
import { LightField } from "./lightField";
import { panFor } from "./spatial";

const spec = (overrides: Partial<SceneSpec["haptic"]> = {}): SceneSpec => ({
  schema_version: "1.0.0", seq: 1, mood: { valence: 0, arousal: 0 },
  music: { key: "C_major", bpm: 80, density: 0.5, brightness: 0.5 },
  light: { hue: 20, sat: 0.5, breathe_rate: 0.2 },
  haptic: { pattern: "pulse", intensity: 0.5, sync: "free", ...overrides },
  spatial: { pan_bias: 0.2, width: 0.8 }, confidence: 1, abstain: false, reason: "test"
});

afterEach(() => vi.useRealTimers());

describe("audio target mapping", () => {
  it("keeps output targets within safe musical bounds", () => {
    const targets = mapSceneToAudioTargets({ ...spec(), music: { ...spec().music, bpm: 999, density: 4, brightness: -2 } });
    expect(targets.bpm).toBe(110);
    expect(targets.density).toBeGreaterThanOrEqual(0.08);
    expect(targets.density).toBeLessThanOrEqual(0.86);
    expect(targets.brightnessHz).toBeGreaterThanOrEqual(260);
  });
});

describe("room-pinned pan", () => {
  it("uses pan bias without a compass and heading weighted by width with one", () => {
    expect(panFor(spec(), null)).toBeCloseTo(0.2);
    expect(panFor(spec(), 90)).toBeCloseTo(1);
    expect(panFor(spec(), 270)).toBeCloseTo(-0.6);
  });
});

describe("light field", () => {
  it("renders a breathing radial bloom from the light spec", () => {
    const addColorStop = vi.fn();
    const gradient = { addColorStop } as unknown as CanvasGradient;
    const createRadialGradient = vi.fn(() => gradient);
    const fillRect = vi.fn();
    const context = { fillStyle: "" as string | CanvasGradient, fillRect, createRadialGradient } as unknown as CanvasRenderingContext2D;
    const canvas = { width: 100, height: 200, getContext: vi.fn(() => context) } as unknown as HTMLCanvasElement;
    const request = vi.spyOn(globalThis, "requestAnimationFrame").mockReturnValue(1);
    const light = new LightField(canvas);
    light.update(spec());
    light.tick(1_250);
    expect(fillRect).toHaveBeenCalledWith(0, 0, 100, 200);
    expect(fillRect).toHaveBeenCalledTimes(2); // base wash + bloom overlay
    expect(createRadialGradient).toHaveBeenCalledOnce();
    const stops = addColorStop.mock.calls.map((call) => call[1] as string);
    expect(stops).toHaveLength(3);
    expect(stops.some((color) => color.startsWith("hsl(20 "))).toBe(true); // hue 20 from the spec
    expect(request).toHaveBeenCalledOnce();
    light.stop();
    request.mockRestore();
  });

  it("freezes the breath phase under reduced motion", () => {
    const addColorStop = vi.fn();
    const createRadialGradient = vi.fn(() => ({ addColorStop }) as unknown as CanvasGradient);
    const context = { fillStyle: "" as string | CanvasGradient, fillRect: vi.fn(), createRadialGradient } as unknown as CanvasRenderingContext2D;
    const canvas = { width: 100, height: 200, getContext: vi.fn(() => context) } as unknown as HTMLCanvasElement;
    vi.spyOn(globalThis, "requestAnimationFrame").mockReturnValue(1);
    const light = new LightField(canvas);
    light.setReducedMotion(true);
    light.update(spec());
    light.tick(1_250);
    const first = addColorStop.mock.calls.map((call) => call[1] as string);
    light.tick(9_999); // a very different time...
    const second = addColorStop.mock.calls.slice(3).map((call) => call[1] as string);
    expect(second).toEqual(first); // ...produces an identical, non-breathing field
    light.stop();
  });
});

describe("haptics", () => {
  it("emits a heartbeat pattern and cancels on off", () => {
    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: vibrate });
    const haptics = new Haptics(() => ({ seconds: 0, bpm: { value: 60 } }));
    haptics.update(spec({ pattern: "heartbeat", intensity: 0.5 }));
    expect(vibrate).toHaveBeenCalledWith([63, 80, 63]);
    haptics.update(spec({ pattern: "off" }));
    expect(vibrate).toHaveBeenLastCalledWith(0);
    haptics.stop();
  });

  it("re-derives transport timing instead of accumulating a local clock", () => {
    vi.useFakeTimers();
    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: vibrate });
    let seconds = 0.25;
    const haptics = new Haptics(() => ({ seconds, bpm: { value: 60 } }));
    haptics.update(spec({ sync: "transport" }));
    seconds = 1.1;
    vi.advanceTimersByTime(750);
    expect(vibrate).toHaveBeenCalledTimes(2);
    haptics.stop();
  });
});
