import { startCompass } from "./fusion/compass";
import { startCamera } from "./fusion/frameGrab";
import { initLifecycle } from "./lifecycle";
import { createPerceptionLoop } from "./perception/loop";
import { createAudioEngine } from "./render/audioEngine";
import { triggerHaptics } from "./render/haptics";
import { renderLightField } from "./render/lightField";
import { renderSpatial } from "./render/spatial";

function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : "Unavailable on this device.";
}

export function bootstrap(): void {
  const begin = document.querySelector<HTMLButtonElement>("#begin");
  const status = document.querySelector<HTMLParagraphElement>("#status");

  if (!begin || !status) {
    return;
  }

  const setStatus = (message: string): void => {
    status.textContent = message;
  };
  const audio = createAudioEngine();
  const perception = createPerceptionLoop();
  let wakeLock: WakeLockSentinel | null = null;

  const acquireWakeLock = async (): Promise<void> => {
    if (!("wakeLock" in navigator) || !navigator.wakeLock) {
      setStatus("Screen wake lock is unavailable.");
      return;
    }

    try {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", lifecycle.notifyWakeLockLost, { once: true });
    } catch (error) {
      setStatus(`Screen wake lock unavailable: ${messageFor(error)}`);
    }
  };

  const lifecycle = initLifecycle({
    onHidden: () => {
      setStatus("Paused while the app is in the background.");
    },
    onVisible: () => {
      void acquireWakeLock();
    },
    onWakeLockLost: () => {
      wakeLock = null;
      setStatus("Screen wake lock was released.");
    }
  });

  begin.addEventListener("click", () => {
    begin.disabled = true;
    void (async (): Promise<void> => {
      const unavailable: string[] = [];

      try {
        await audio.start();
      } catch (error) {
        unavailable.push(`audio: ${messageFor(error)}`);
      }

      await acquireWakeLock();

      try {
        await startCamera(() => setStatus("Camera stream ended."));
      } catch (error) {
        unavailable.push(`camera: ${messageFor(error)}`);
      }

      if (!triggerHaptics()) {
        unavailable.push("vibration");
      }

      try {
        await startCompass(() => undefined);
      } catch (error) {
        unavailable.push(`compass: ${messageFor(error)}`);
      }

      perception.start();
      renderLightField();
      renderSpatial();
      setStatus(
        unavailable.length === 0
          ? "SENSE session is running."
          : `SENSE session is running with unavailable ${unavailable.join(", ")}.`
      );
    })();
  }, { once: true });
}

bootstrap();
