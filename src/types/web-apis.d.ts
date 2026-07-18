interface Navigator {
  wakeLock?: {
    request(type: "screen"): Promise<WakeLockSentinel>;
  };
}

interface WakeLockSentinel extends EventTarget {
  readonly released: boolean;
  release(): Promise<void>;
}

interface DeviceOrientationEvent {
  readonly webkitCompassHeading?: number;
}

interface DeviceOrientationEventWithPermission {
  requestPermission?: () => Promise<PermissionState>;
}

interface Window {
  DeviceOrientationEvent?: DeviceOrientationEventWithPermission;
}
