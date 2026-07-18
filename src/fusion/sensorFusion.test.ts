import { describe, expect, it } from "vitest";
import { SensorFusion } from "./sensorFusion";

const frame = (value: number): Float32Array => new Float32Array(32 * 32).fill(value);

describe("SensorFusion", () => {
  it.each([
    [0, "dark"],
    [1, "blown"],
    [0.5, "occluded"]
  ] as const)("marks a flat %s frame as %s", (value, reason) => {
    const features = new SensorFusion().update(frame(value), { r: 128, g: 128, b: 128 });

    expect(features.insufficient).toBe(true);
    expect(features.insufficiencyReason).toBe(reason);
  });

  it("reports EMA-smoothed motion for alternating frames", () => {
    const fusion = new SensorFusion();
    fusion.update(frame(0), { r: 0, g: 0, b: 0 });
    const features = fusion.update(frame(1), { r: 255, g: 255, b: 255 });

    expect(features.motionEnergy).toBeCloseTo(0.4);
  });

  it("converts mean RGB to HSL hue and saturation", () => {
    const features = new SensorFusion().update(frame(0.5), { r: 255, g: 0, b: 0 });

    expect(features.hueMean).toBe(0);
    expect(features.satMean).toBe(1);
  });
});
