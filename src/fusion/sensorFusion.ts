export interface RgbMean {
  r: number;
  g: number;
  b: number;
}

export interface FusionFeatures {
  motionEnergy: number;
  lumaMean: number;
  lumaVar: number;
  hueMean: number;
  satMean: number;
  insufficient: boolean;
  insufficiencyReason: "dark" | "blown" | "occluded" | null;
}

const MOTION_ALPHA = 0.4;
const DARK_LUMA = 0.06;
const BLOWN_LUMA = 0.94;
const LOW_VARIANCE = 0.002;

export class SensorFusion {
  private previousLuma: Float32Array | null = null;
  private motionEnergy = 0;

  update(luma: Float32Array, rgbMean: RgbMean): FusionFeatures {
    const { mean: lumaMean, variance: lumaVar } = lumaStatistics(luma);
    const frameDifference = this.frameDifference(luma);
    const { hue, saturation } = rgbToHsl(rgbMean);
    const insufficiencyReason = insufficientReason(lumaMean, lumaVar);

    return {
      motionEnergy: this.motionEnergy,
      lumaMean,
      lumaVar,
      hueMean: hue,
      satMean: saturation,
      insufficient: insufficiencyReason !== null,
      insufficiencyReason
    };
  }

  private frameDifference(luma: Float32Array): number {
    if (!this.previousLuma || this.previousLuma.length !== luma.length) {
      this.previousLuma = new Float32Array(luma.length);
      this.previousLuma.set(luma);
      this.motionEnergy = 0;
      return 0;
    }

    let sum = 0;
    for (let index = 0; index < luma.length; index += 1) {
      const current = luma[index] ?? 0;
      const previous = this.previousLuma[index] ?? 0;
      sum += Math.abs(current - previous);
      this.previousLuma[index] = current;
    }

    const meanDifference = luma.length === 0 ? 0 : sum / luma.length;
    this.motionEnergy = MOTION_ALPHA * meanDifference + (1 - MOTION_ALPHA) * this.motionEnergy;
    return meanDifference;
  }
}

function lumaStatistics(luma: Float32Array): { mean: number; variance: number } {
  if (luma.length === 0) {
    return { mean: 0, variance: 0 };
  }

  let sum = 0;
  let sumSquares = 0;
  for (const value of luma) {
    sum += value;
    sumSquares += value * value;
  }

  const mean = sum / luma.length;
  return { mean, variance: Math.max(0, sumSquares / luma.length - mean * mean) };
}

function rgbToHsl({ r, g, b }: RgbMean): { hue: number; saturation: number } {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const delta = max - min;

  if (delta === 0) {
    return { hue: 0, saturation: 0 };
  }

  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  let hueSegment: number;
  if (max === red) {
    hueSegment = ((green - blue) / delta) % 6;
  } else if (max === green) {
    hueSegment = (blue - red) / delta + 2;
  } else {
    hueSegment = (red - green) / delta + 4;
  }

  return { hue: Math.round((hueSegment * 60 + 360) % 360), saturation };
}

function insufficientReason(mean: number, variance: number): FusionFeatures["insufficiencyReason"] {
  if (mean < DARK_LUMA) {
    return "dark";
  }
  if (mean > BLOWN_LUMA) {
    return "blown";
  }
  if (variance < LOW_VARIANCE) {
    return "occluded";
  }
  return null;
}
