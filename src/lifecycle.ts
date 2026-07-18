export interface LifecycleHandlers {
  onHidden(): void;
  onVisible(): void;
  onWakeLockLost(): void;
}

export interface LifecycleController {
  dispose(): void;
  notifyWakeLockLost(): void;
}

export function initLifecycle(handlers: LifecycleHandlers): LifecycleController {
  const onVisibilityChange = (): void => {
    if (document.visibilityState === "visible") {
      handlers.onVisible();
      return;
    }

    handlers.onHidden();
  };

  document.addEventListener("visibilitychange", onVisibilityChange);

  return {
    dispose: (): void => document.removeEventListener("visibilitychange", onVisibilityChange),
    notifyWakeLockLost: handlers.onWakeLockLost
  };
}
