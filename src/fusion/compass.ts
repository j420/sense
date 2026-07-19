const FILTER_ALPHA = 0.15;
const START_TIMEOUT_MS = 2_000;

export class Compass {
  private callbacks = new Set<(deg: number) => void>();
  private headingValue: number | null = null;
  private smoothedCos = 0;
  private smoothedSin = 0;
  private started = false;
  private timeoutId: ReturnType<typeof setTimeout> | null = null;
  private resolveStart: ((available: boolean) => void) | null = null;

  get heading(): number | null {
    return this.headingValue;
  }

  async start(): Promise<boolean> {
    if (this.started) {
      return this.headingValue !== null;
    }

    const orientation = window.DeviceOrientationEvent;
    if (!orientation) {
      return false;
    }

    try {
      if (orientation.requestPermission && await orientation.requestPermission() !== "granted") {
        return false;
      }
    } catch {
      return false;
    }

    this.started = true;
    if (orientation.requestPermission) {
      window.addEventListener("deviceorientation", this.onIosOrientation);
    } else {
      window.addEventListener("deviceorientationabsolute", this.onAndroidOrientation);
    }

    return new Promise<boolean>((resolve) => {
      this.resolveStart = resolve;
      // Report "not yet available" after the warm-up window but keep listening: on Android the first
      // absolute-orientation sample often arrives after >2s, and tearing down would disable spatial for good.
      this.timeoutId = setTimeout(() => this.resolveAvailability(false), START_TIMEOUT_MS);
    });
  }

  stop(): void {
    window.removeEventListener("deviceorientation", this.onIosOrientation);
    window.removeEventListener("deviceorientationabsolute", this.onAndroidOrientation);
    this.started = false;
    this.resolveAvailability(false);
  }

  onHeading(callback: (deg: number) => void): void {
    this.callbacks.add(callback);
  }

  private onAndroidOrientation = (event: DeviceOrientationEvent): void => {
    if (event.absolute !== true || event.alpha === null) {
      return;
    }

    this.acceptHeading((360 - event.alpha) % 360);
  };

  private onIosOrientation = (event: DeviceOrientationEvent): void => {
    if (event.webkitCompassHeading === undefined) {
      return;
    }

    this.acceptHeading(event.webkitCompassHeading);
  };

  private acceptHeading(rawHeading: number): void {
    const radians = rawHeading * Math.PI / 180;
    const rawCos = Math.cos(radians);
    const rawSin = Math.sin(radians);

    if (this.headingValue === null) {
      this.smoothedCos = rawCos;
      this.smoothedSin = rawSin;
    } else {
      this.smoothedCos = FILTER_ALPHA * rawCos + (1 - FILTER_ALPHA) * this.smoothedCos;
      this.smoothedSin = FILTER_ALPHA * rawSin + (1 - FILTER_ALPHA) * this.smoothedSin;
    }

    this.headingValue = (Math.atan2(this.smoothedSin, this.smoothedCos) * 180 / Math.PI + 360) % 360;
    this.resolveAvailability(true);
    for (const callback of this.callbacks) {
      callback(this.headingValue);
    }
  }

  private resolveAvailability(available: boolean): void {
    if (this.timeoutId !== null) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
    this.resolveStart?.(available);
    this.resolveStart = null;
  }
}

export interface CompassSession {
  stop(): void;
}

/** @deprecated Prefer Compass for heading state and graceful availability handling. */
export async function startCompass(onHeading: (heading: number | null) => void): Promise<CompassSession> {
  const compass = new Compass();
  compass.onHeading(onHeading);
  await compass.start();
  return compass;
}
