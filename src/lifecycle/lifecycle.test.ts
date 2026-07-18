import { afterEach, describe, expect, it, vi } from "vitest";
import { initLifecycle } from "../lifecycle";

describe("initLifecycle", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("re-acquires wake lock through the visible handler", () => {
    const wakeLock = { request: vi.fn() };
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: wakeLock });
    let visibilityState: DocumentVisibilityState = "hidden";
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => visibilityState
    });
    const reacquireWakeLock = vi.fn(() => navigator.wakeLock?.request("screen"));
    const lifecycle = initLifecycle({
      onHidden: vi.fn(),
      onVisible: reacquireWakeLock,
      onWakeLockLost: vi.fn()
    });

    visibilityState = "visible";
    document.dispatchEvent(new Event("visibilitychange"));

    expect(reacquireWakeLock).toHaveBeenCalledOnce();
    expect(wakeLock.request).toHaveBeenCalledWith("screen");
    lifecycle.dispose();
  });
});
