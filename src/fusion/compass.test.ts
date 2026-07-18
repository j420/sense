import { afterEach, describe, expect, it, vi } from "vitest";
import { Compass } from "./compass";

function absoluteEvent(alpha: number): DeviceOrientationEvent {
  const event = new Event("deviceorientationabsolute") as DeviceOrientationEvent;
  Object.defineProperties(event, {
    absolute: { value: true },
    alpha: { value: alpha }
  });
  return event;
}

describe("Compass", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("filters headings across north on the shortest circular arc", async () => {
    Object.defineProperty(window, "DeviceOrientationEvent", { configurable: true, value: class {} });
    const compass = new Compass();
    const started = compass.start();

    window.dispatchEvent(absoluteEvent(1));
    await expect(started).resolves.toBe(true);
    window.dispatchEvent(absoluteEvent(359));
    window.dispatchEvent(absoluteEvent(1));
    window.dispatchEvent(absoluteEvent(359));

    const heading = compass.heading;
    expect(heading).not.toBeNull();
    expect(Math.min(heading ?? 180, 360 - (heading ?? 180))).toBeLessThan(5);
    compass.stop();
  });

  it("tracks a gradual heading ramp", async () => {
    Object.defineProperty(window, "DeviceOrientationEvent", { configurable: true, value: class {} });
    const compass = new Compass();
    const started = compass.start();

    window.dispatchEvent(absoluteEvent(360));
    await started;
    for (let alpha = 330; alpha >= 300; alpha -= 10) {
      window.dispatchEvent(absoluteEvent(alpha));
    }

    expect(compass.heading).toBeGreaterThan(5);
    expect(compass.heading).toBeLessThan(60);
    compass.stop();
  });

  it("resolves false when no heading event arrives", async () => {
    vi.useFakeTimers();
    Object.defineProperty(window, "DeviceOrientationEvent", { configurable: true, value: class {} });
    const compass = new Compass();
    const started = compass.start();

    await vi.advanceTimersByTimeAsync(2_000);

    await expect(started).resolves.toBe(false);
    expect(compass.heading).toBeNull();
  });
});
