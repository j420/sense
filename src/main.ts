import * as Tone from "tone";
import { Compass } from "./fusion/compass";
import { FrameGrabber, startCamera } from "./fusion/frameGrab";
import { SensorFusion } from "./fusion/sensorFusion";
import { AbstentionMachine } from "./guardrails/abstention";
import { initLifecycle } from "./lifecycle";
import { createPerceptionLoop, type PerceptionLoop } from "./perception/loop";
import { createOpenAIClient } from "./perception/openaiClient";
import { WeatherTool } from "./perception/weatherTool";
import { AudioEngine } from "./render/audioEngine";
import { Haptics, triggerHaptics } from "./render/haptics";
import { LightField } from "./render/lightField";
import { SpatialRenderer } from "./render/spatial";
import { Interpolator } from "./state/interpolate";
import { SpecStore } from "./state/specStore";
import { Telemetry } from "./telemetry/log";
import { Inspector } from "./ui/inspector";

const errorMessage = (error: unknown): string => error instanceof Error ? error.message : "Unavailable on this device.";
type Camera = Awaited<ReturnType<typeof startCamera>>;

export function bootstrap(): void {
  const required = <T extends Element>(selector: string): T | null => document.querySelector<T>(selector);
  const begin = required<HTMLButtonElement>("#begin"), stop = required<HTMLButtonElement>("#stop"), status = required<HTMLParagraphElement>("#status"), canvas = required<HTMLCanvasElement>("#light-field"), inspectorRoot = required<HTMLElement>("#inspector"), consent = required<HTMLElement>("#consent"), sensing = required<HTMLButtonElement>("#start-sensing"), manual = required<HTMLButtonElement>("#start-manual"), cancel = required<HTMLButtonElement>("#cancel-consent"), weatherOptIn = required<HTMLInputElement>("#weather-opt-in"), controls = required<HTMLElement>("#session-controls"), pause = required<HTMLButtonElement>("#pause"), mute = required<HTMLButtonElement>("#mute"), hapticsToggle = required<HTMLButtonElement>("#haptics-toggle"), calm = required<HTMLButtonElement>("#calm"), advanced = required<HTMLButtonElement>("#advanced");
  if (!begin || !stop || !status || !canvas || !inspectorRoot || !consent || !sensing || !manual || !cancel || !weatherOptIn || !controls || !pause || !mute || !hapticsToggle || !calm || !advanced) return;
  const setStatus = (text: string): void => { status.textContent = text; };
  const store = new SpecStore(), interpolator = new Interpolator(store), telemetry = new Telemetry(), audio = new AudioEngine(), light = new LightField(canvas), haptics = new Haptics(() => Tone.getTransport()), inspector = new Inspector(inspectorRoot, store);
  let perception: PerceptionLoop | null = null, camera: Camera | null = null, compass: Compass | null = null, spatial: SpatialRenderer | null = null, wakeLock: WakeLockSentinel | null = null, frame: number | null = null;
  let active = false, sensingActive = false, userPaused = false, hapticsEnabled = true, muted = false, sessionEpoch = 0, lastFrame = performance.now();
  const current = (): number => sessionEpoch;
  const resize = (): void => light.resize(Math.min(window.innerWidth * (devicePixelRatio || 1), 2160), Math.min(window.innerHeight * (devicePixelRatio || 1), 2160));
  window.addEventListener("resize", resize);
  const acquireWake = async (epoch: number): Promise<void> => { if (!("wakeLock" in navigator) || !navigator.wakeLock) return; try { const lock = await navigator.wakeLock.request("screen"); if (!active || epoch !== current()) { await lock.release(); return; } wakeLock = lock; lock.addEventListener("release", lifecycle.notifyWakeLockLost, { once: true }); } catch { setStatus("Screen wake lock is unavailable."); } };
  const lifecycle = initLifecycle({ onHidden: () => { perception?.stop(); haptics.stop(); Tone.getTransport().pause(); }, onVisible: () => { if (!active) return; lastFrame = performance.now(); void acquireWake(current()); if (sensingActive && !userPaused && camera) perception?.start(); if (!userPaused) Tone.getTransport().start(); }, onWakeLockLost: () => { wakeLock = null; } });
  const cameraEnded = (): void => { sensingActive = false; perception?.stop(); perception = null; camera?.stop(); camera = null; setStatus("Camera disconnected. Continue manually, or reconnect camera."); pause.textContent = "Reconnect camera"; };
  const runRender = (): void => { lastFrame = performance.now(); const render = (now: number): void => { if (!active) return; interpolator.tick(now - lastFrame); lastFrame = now; const spec = store.current; light.update(spec); audio.update(spec); spatial?.update(spec); if (hapticsEnabled) haptics.update(spec); inspector.update(); frame = requestAnimationFrame(render); }; frame = requestAnimationFrame(render); };
  const connectCamera = async (epoch: number, useWeather: boolean): Promise<void> => { try { const next = await startCamera(cameraEnded); if (!active || epoch !== current()) { next.stop(); return; } camera?.stop(); camera = next; sensingActive = true; perception?.stop(); perception = createPerceptionLoop({ grab: new FrameGrabber(next.video), fusion: new SensorFusion(), weather: new WeatherTool(useWeather), client: createOpenAIClient(), store, abstention: new AbstentionMachine(), telemetry, onStatus: setStatus }); if (!userPaused) perception.start(); pause.textContent = "Pause sensing"; } catch (error) { sensingActive = false; setStatus(`Camera unavailable. Continuing manually: ${errorMessage(error)}`); } };
  const end = async (): Promise<void> => { sessionEpoch += 1; active = false; sensingActive = false; perception?.stop(); perception = null; camera?.stop(); camera = null; compass?.stop(); compass = null; spatial?.dispose(); spatial = null; haptics.stop(); audio.dispose(); Tone.getTransport().stop(); light.stop(); if (frame !== null) cancelAnimationFrame(frame); frame = null; if (wakeLock && !wakeLock.released) await wakeLock.release(); wakeLock = null; begin.hidden = false; begin.disabled = false; stop.hidden = true; controls.hidden = true; inspectorRoot.dataset.open = "false"; setStatus("Session ended. Ready when you are."); };
  const start = async (withSensing: boolean): Promise<void> => { if (active) return; const epoch = ++sessionEpoch; active = true; userPaused = false; muted = false; hapticsEnabled = true; begin.disabled = true; consent.hidden = true; mute.textContent = "Mute"; hapticsToggle.textContent = "Haptics off"; calm.textContent = "Calm mode"; calm.dataset.active = "false"; pause.textContent = "Pause sensing"; light.setReducedMotion(false); try { await audio.init(); await Tone.start(); if (!active || epoch !== current()) return; audio.start(); audio.setMuted(false); } catch (error) { setStatus(`Audio unavailable: ${errorMessage(error)}`); } void acquireWake(epoch); if (hapticsEnabled) triggerHaptics(); try { compass = new Compass(); await compass.start(); if (active && epoch === current()) { const context = Tone.getContext().rawContext; if (context instanceof AudioContext) { spatial = new SpatialRenderer(context, compass); audio.attachSpatial(spatial); } } } catch { /* spatial safely falls back to pan bias */ }
    inspector.mount(); resize(); light.update(store.current); light.start(); runRender(); begin.hidden = true; stop.hidden = false; controls.hidden = false; if (withSensing) await connectCamera(epoch, weatherOptIn.checked); if (active && epoch === current()) setStatus(withSensing && sensingActive ? "SENSE is sensing your environment." : "Manual session active. Use Controls to shape the scene."); };
  begin.addEventListener("click", () => { consent.hidden = false; }); cancel.addEventListener("click", () => { consent.hidden = true; }); sensing.addEventListener("click", () => { void start(true); }); manual.addEventListener("click", () => { void start(false); }); stop.addEventListener("click", () => { void end(); });
  pause.addEventListener("click", () => { if (!camera) { void connectCamera(current(), weatherOptIn.checked); return; } userPaused = !userPaused; if (userPaused) { perception?.stop(); pause.textContent = "Resume sensing"; setStatus("Sensing paused; your current scene is held."); } else { perception?.start(); pause.textContent = "Pause sensing"; setStatus("Sensing resumed."); } });
  mute.addEventListener("click", () => { muted = !muted; audio.setMuted(muted); mute.textContent = muted ? "Unmute" : "Mute"; }); hapticsToggle.addEventListener("click", () => { hapticsEnabled = !hapticsEnabled; if (!hapticsEnabled) haptics.stop(); hapticsToggle.textContent = hapticsEnabled ? "Haptics off" : "Haptics on"; }); calm.addEventListener("click", () => { const reduced = calm.dataset.active !== "true"; calm.dataset.active = String(reduced); calm.textContent = reduced ? "Full motion" : "Calm mode"; light.setReducedMotion(reduced); }); advanced.addEventListener("click", () => { inspectorRoot.dataset.open = inspectorRoot.dataset.open === "true" ? "false" : "true"; });
}
bootstrap();
