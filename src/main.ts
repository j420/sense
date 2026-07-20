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
import { TransparencyHud } from "./ui/transparencyHud";
import { accentVars, heroCopy, type HeroPhase } from "./ui/hero";
import { INTENTS, type Intent } from "./config/intents";
import { DEFAULT_ARC, SESSION_LENGTHS, arcEnvelope, isComplete, remainingSeconds, type ArcConfig } from "./session/arc";
import { CALM_BREATH, breathAt } from "./session/breathing";
import { createStorage } from "./session/storage";
import { loadProfile, recordCheckin, recordIntent, recordSession, saveProfile, suggestIntent, type Profile } from "./session/profile";
import { sceneFromHash, sceneShareUrl } from "./session/share";
import { buildReceipt } from "./session/receipt";
import { MicSense } from "./fusion/micSense";

const errorMessage = (error: unknown): string => error instanceof Error ? error.message : "Unavailable on this device.";
type Camera = Awaited<ReturnType<typeof startCamera>>;

export function bootstrap(): void {
  const required = <T extends Element>(selector: string): T | null => document.querySelector<T>(selector);
  const begin = required<HTMLButtonElement>("#begin"), stop = required<HTMLButtonElement>("#stop"), status = required<HTMLParagraphElement>("#status"), canvas = required<HTMLCanvasElement>("#light-field"), inspectorRoot = required<HTMLElement>("#inspector"), consent = required<HTMLElement>("#consent"), sensing = required<HTMLButtonElement>("#start-sensing"), manual = required<HTMLButtonElement>("#start-manual"), cancel = required<HTMLButtonElement>("#cancel-consent"), weatherOptIn = required<HTMLInputElement>("#weather-opt-in"), controls = required<HTMLElement>("#session-controls"), pause = required<HTMLButtonElement>("#pause"), mute = required<HTMLButtonElement>("#mute"), hapticsToggle = required<HTMLButtonElement>("#haptics-toggle"), calm = required<HTMLButtonElement>("#calm"), advanced = required<HTMLButtonElement>("#advanced"), explain = required<HTMLButtonElement>("#explain"), intentsRoot = required<HTMLElement>("#intents"), hudRoot = required<HTMLElement>("#hud"), app = required<HTMLElement>("#app"), heroEyebrow = required<HTMLElement>("#hero-eyebrow"), heroTitle = required<HTMLElement>("#hero-title"), heroSub = required<HTMLElement>("#hero-sub"), micOptIn = required<HTMLInputElement>("#mic-opt-in"), lengthPicker = required<HTMLElement>("#length-picker"), breath = required<HTMLElement>("#breath"), breathCircle = required<HTMLElement>(".breath-circle"), breathLabel = required<HTMLElement>("#breath-label"), sessionExtras = required<HTMLElement>("#session-extras"), breatheBtn = required<HTMLButtonElement>("#breathe"), shareBtn = required<HTMLButtonElement>("#share"), receiptBtn = required<HTMLButtonElement>("#receipt"), timer = required<HTMLElement>("#timer"), checkin = required<HTMLElement>("#checkin"), checkinPrompt = required<HTMLElement>("#checkin-prompt"), checkinScale = required<HTMLElement>("#checkin-scale"), checkinSkip = required<HTMLButtonElement>("#checkin-skip");
  if (!begin || !stop || !status || !canvas || !inspectorRoot || !consent || !sensing || !manual || !cancel || !weatherOptIn || !controls || !pause || !mute || !hapticsToggle || !calm || !advanced || !explain || !intentsRoot || !hudRoot || !app || !heroEyebrow || !heroTitle || !heroSub || !micOptIn || !lengthPicker || !breath || !breathCircle || !breathLabel || !sessionExtras || !breatheBtn || !shareBtn || !receiptBtn || !timer || !checkin || !checkinPrompt || !checkinScale || !checkinSkip) return;
  const root = document.documentElement;
  const setStatus = (text: string): void => { status.textContent = text; };
  const store = new SpecStore(), interpolator = new Interpolator(store), telemetry = new Telemetry(), audio = new AudioEngine(), light = new LightField(canvas), haptics = new Haptics(() => Tone.getTransport()), inspector = new Inspector(inspectorRoot, store), hud = new TransparencyHud(hudRoot, store);
  let perception: PerceptionLoop | null = null, camera: Camera | null = null, compass: Compass | null = null, spatial: SpatialRenderer | null = null, wakeLock: WakeLockSentinel | null = null, frame: number | null = null;
  let active = false, sensingActive = false, userPaused = false, hapticsEnabled = true, muted = false, sessionEpoch = 0, lastFrame = performance.now();
  let phase: HeroPhase = "idle", lastPerception: "ACTIVE" | "HOLD" | null = null, heroSig = "";
  const storage = createStorage();
  let profile: Profile = loadProfile(storage);
  let arc: ArcConfig = DEFAULT_ARC;
  let sessionStart = performance.now(), breathing = false;
  let overrides = 0, proposalsSeen = 0, proposalsHeld = 0, checkinBefore: number | null = null;
  let mic: MicSense | null = null;
  let sharedScene = sceneFromHash(location.hash);
  const current = (): number => sessionEpoch;
  const refreshHero = (): void => { const copy = heroCopy({ phase, intent: store.intent, perception: phase === "sensing" ? lastPerception : null }); const sig = `${phase}|${copy.eyebrow}|${copy.title}|${copy.subline}`; if (sig !== heroSig) { heroSig = sig; heroEyebrow.textContent = copy.eyebrow; heroTitle.textContent = copy.title; heroSub.textContent = copy.subline; } app.dataset.phase = phase; };
  const setPhase = (next: HeroPhase): void => { phase = next; refreshHero(); };
  const applyAccent = (): void => { const { accent, glow } = accentVars(store.current.light.hue, store.current.light.sat); root.style.setProperty("--accent", accent); root.style.setProperty("--glow", glow); };
  const resetAccent = (): void => { root.style.removeProperty("--accent"); root.style.removeProperty("--glow"); };
  const updateTimer = (elapsedMs: number): void => { const rem = remainingSeconds(elapsedMs, arc); if (rem === null) { if (!timer.hidden) timer.hidden = true; return; } timer.hidden = false; const text = `${Math.floor(rem / 60)}:${String(rem % 60).padStart(2, "0")}`; if (timer.textContent !== text) timer.textContent = text; };
  const updateBreath = (elapsedMs: number): void => { const b = breathAt(elapsedMs, CALM_BREATH); breathCircle.style.transform = `scale(${(0.5 + b.scale * 0.5).toFixed(3)})`; if (breathLabel.textContent !== b.label) breathLabel.textContent = b.label; };
  const syncIntentUI = (): void => { const active = store.intent ?? "auto"; intentsRoot.querySelectorAll<HTMLElement>(".intent-chip").forEach((chip) => { chip.dataset.active = String(chip.dataset.intent === active); }); };
  const selectIntent = (intent: Intent | null): void => { store.setIntent(intent); syncIntentUI(); refreshHero(); overrides += 1; if (intent) { profile = recordIntent(profile, intent); saveProfile(storage, profile); } const preset = intent ? INTENTS.find((item) => item.id === intent) : null; setStatus(preset ? `Intent: ${preset.label} — ${preset.blurb}.` : "Intent cleared. Following the model."); };
  const chip = (label: string, key: string, onClick: () => void): void => { const button = document.createElement("button"); button.type = "button"; button.className = "intent-chip"; button.dataset.intent = key; button.textContent = label; button.addEventListener("click", onClick); intentsRoot.append(button); };
  chip("Auto", "auto", () => selectIntent(null));
  for (const preset of INTENTS) chip(preset.label, preset.id, () => selectIntent(preset.id));
  const lengthButtons: HTMLButtonElement[] = [];
  SESSION_LENGTHS.forEach((option, index) => {
    const button = document.createElement("button");
    button.type = "button"; button.className = "intent-chip"; button.textContent = option.label; button.dataset.active = String(index === 0);
    button.addEventListener("click", () => { arc = { ...DEFAULT_ARC, totalMs: option.ms }; lengthButtons.forEach((b, i) => { b.dataset.active = String(i === index); }); });
    lengthButtons.push(button); lengthPicker.append(button);
  });
  let checkinResolve: ((value: number | null) => void) | null = null;
  const resolveCheckin = (value: number | null): void => { checkin.hidden = true; const resolve = checkinResolve; checkinResolve = null; resolve?.(value); };
  const askCheckin = (prompt: string): Promise<number | null> => new Promise((resolve) => { checkinResolve?.(null); checkinResolve = resolve; checkinPrompt.textContent = prompt; checkin.hidden = false; });
  checkinSkip.addEventListener("click", () => resolveCheckin(null));
  for (let value = 1; value <= 5; value += 1) {
    const button = document.createElement("button");
    button.type = "button"; button.className = "checkin-dot"; button.textContent = String(value); button.setAttribute("aria-label", `${value} of 5`);
    button.addEventListener("click", () => resolveCheckin(value));
    checkinScale.append(button);
  }
  const downloadText = (name: string, text: string): void => { const blob = new Blob([text], { type: "text/plain" }); const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = name; document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1_000); };
  const resize = (): void => light.resize(Math.min(window.innerWidth * (devicePixelRatio || 1), 2160), Math.min(window.innerHeight * (devicePixelRatio || 1), 2160));
  window.addEventListener("resize", resize);
  const acquireWake = async (epoch: number): Promise<void> => { if (!("wakeLock" in navigator) || !navigator.wakeLock) return; try { const lock = await navigator.wakeLock.request("screen"); if (!active || epoch !== current()) { await lock.release(); return; } wakeLock = lock; lock.addEventListener("release", lifecycle.notifyWakeLockLost, { once: true }); } catch { setStatus("Screen wake lock is unavailable."); } };
  const lifecycle = initLifecycle({ onHidden: () => { perception?.stop(); haptics.stop(); Tone.getTransport().pause(); }, onVisible: () => { if (!active) return; lastFrame = performance.now(); void acquireWake(current()); if (sensingActive && !userPaused && camera) perception?.start(); if (!userPaused) Tone.getTransport().start(); }, onWakeLockLost: () => { wakeLock = null; } });
  const cameraEnded = (): void => { sensingActive = false; perception?.stop(); perception = null; camera?.stop(); camera = null; lastPerception = null; if (active) setPhase("manual"); setStatus("Camera disconnected. Continue manually, or reconnect camera."); pause.textContent = "Reconnect camera"; };
  const runRender = (): void => { lastFrame = performance.now(); const render = (now: number): void => { if (!active) return; interpolator.tick(now - lastFrame); lastFrame = now; const spec = store.current; light.update(spec); audio.update(spec); spatial?.update(spec); if (hapticsEnabled) haptics.update(spec); inspector.update(); applyAccent();
      const elapsed = now - sessionStart; const env = arcEnvelope(elapsed, arc); audio.setSessionLevel(env); light.setLevel(env); updateTimer(elapsed); if (breathing) updateBreath(elapsed);
      if (!hudRoot.hidden) hud.render();
      if (isComplete(elapsed, arc)) { void end(false); return; }
      frame = requestAnimationFrame(render); }; frame = requestAnimationFrame(render); };
  const connectCamera = async (epoch: number, useWeather: boolean): Promise<void> => { try { const next = await startCamera(cameraEnded); if (!active || epoch !== current()) { next.stop(); return; } camera?.stop(); camera = next; sensingActive = true; if (micOptIn.checked && !mic) { const sense = new MicSense(); if (await sense.start()) mic = sense; else sense.stop(); if (!active || epoch !== current()) { mic?.stop(); mic = null; next.stop(); return; } } perception?.stop(); perception = createPerceptionLoop({ grab: new FrameGrabber(next.video), fusion: new SensorFusion(), weather: new WeatherTool(useWeather), client: createOpenAIClient(), store, abstention: new AbstentionMachine(), telemetry, onStatus: setStatus, onDiagnostics: (diagnostics) => { proposalsSeen += 1; if (!diagnostics.applied) proposalsHeld += 1; hud.record(diagnostics); if (phase === "sensing") { lastPerception = diagnostics.state; refreshHero(); } }, ...(mic ? { ambient: mic } : {}) }); if (!userPaused) perception.start(); pause.textContent = "Pause sensing"; } catch (error) { sensingActive = false; setStatus(`Camera unavailable. Continuing manually: ${errorMessage(error)}`); } };
  const end = async (promptCheckin = true): Promise<void> => {
    const elapsed = performance.now() - sessionStart;
    resolveCheckin(null); // release any pre-session check-in still open
    sessionEpoch += 1; active = false; sensingActive = false; perception?.stop(); perception = null; camera?.stop(); camera = null; compass?.stop(); compass = null; spatial?.dispose(); spatial = null; mic?.stop(); mic = null; haptics.stop(); audio.dispose(); Tone.getTransport().stop(); light.stop(); if (frame !== null) cancelAnimationFrame(frame); frame = null; if (wakeLock && !wakeLock.released) await wakeLock.release(); wakeLock = null;
    begin.hidden = false; begin.disabled = false; stop.hidden = true; controls.hidden = true; intentsRoot.hidden = true; sessionExtras.hidden = true; hudRoot.hidden = true; timer.hidden = true; breath.hidden = true; breathing = false; breatheBtn.dataset.active = "false"; explain.dataset.active = "false"; hud.reset(); store.setIntent(null); syncIntentUI(); inspectorRoot.dataset.open = "false"; lastPerception = null; setPhase("ended"); resetAccent();
    profile = recordSession(profile); saveProfile(storage, profile);
    setStatus("Session ended. Ready when you are.");
    if (promptCheckin && checkinBefore !== null && elapsed > 20_000) {
      const after = await askCheckin("And how do you feel now?");
      if (after !== null) { profile = recordCheckin(profile, checkinBefore, after, Date.now()); saveProfile(storage, profile); const relief = checkinBefore - after; setStatus(relief > 0 ? `You ended calmer (${checkinBefore} → ${after}).` : "Thanks for checking in."); }
    }
    checkinBefore = null;
  };
  const start = async (withSensing: boolean): Promise<void> => {
    if (active) return;
    const epoch = ++sessionEpoch; active = true; userPaused = false; muted = false; hapticsEnabled = true; breathing = false; overrides = 0; proposalsSeen = 0; proposalsHeld = 0; lastPerception = null;
    setPhase(withSensing ? "sensing" : "manual");
    begin.disabled = true; consent.hidden = true; mute.textContent = "Mute"; hapticsToggle.textContent = "Haptics off"; calm.textContent = "Calm mode"; calm.dataset.active = "false"; pause.textContent = "Pause sensing"; breatheBtn.dataset.active = "false"; light.setReducedMotion(false);
    try { await audio.init(); await Tone.start(); if (!active || epoch !== current()) return; audio.start(); audio.setMuted(false); } catch (error) { setStatus(`Audio unavailable: ${errorMessage(error)}`); }
    if (!active || epoch !== current()) return;
    checkinBefore = await askCheckin("How are you feeling right now?");
    if (!active || epoch !== current()) return;
    void acquireWake(epoch); if (hapticsEnabled) triggerHaptics();
    try { compass = new Compass(); await compass.start(); if (active && epoch === current()) { const context = Tone.getContext().rawContext; if (context instanceof AudioContext) { spatial = new SpatialRenderer(context, compass); audio.attachSpatial(spatial); } } } catch { /* spatial safely falls back to pan bias */ }
    if (!active || epoch !== current()) return;
    // Personalization: open in the intent you usually reach for (or the time-of-day default).
    store.setIntent(suggestIntent(profile, new Date().getHours())); syncIntentUI(); refreshHero();
    // A shared scene link, if present, is applied through the human-edit path (validated on decode).
    if (sharedScene) { store.writeFromInspector({ mood: sharedScene.mood, music: sharedScene.music, light: sharedScene.light, haptic: sharedScene.haptic, spatial: sharedScene.spatial }); sharedScene = null; setStatus("Loaded a shared scene."); }
    inspector.mount(); resize(); light.update(store.current); light.start(); sessionStart = performance.now(); runRender();
    begin.hidden = true; stop.hidden = false; controls.hidden = false; intentsRoot.hidden = false; sessionExtras.hidden = false; hud.reset();
    if (withSensing) await connectCamera(epoch, weatherOptIn.checked);
    if (active && epoch === current()) { if (withSensing && !sensingActive) setPhase("manual"); setStatus(withSensing && sensingActive ? "SENSE is sensing your environment." : "Manual session active. Use Controls or an intent to shape the scene."); }
  };
  begin.addEventListener("click", () => { consent.hidden = false; setPhase("consent"); }); cancel.addEventListener("click", () => { consent.hidden = true; if (!active) setPhase("idle"); }); sensing.addEventListener("click", () => { void start(true); }); manual.addEventListener("click", () => { void start(false); }); stop.addEventListener("click", () => { void end(); });
  pause.addEventListener("click", () => { if (!camera) { void connectCamera(current(), weatherOptIn.checked); return; } userPaused = !userPaused; if (userPaused) { perception?.stop(); pause.textContent = "Resume sensing"; setPhase("paused"); setStatus("Sensing paused; your current scene is held."); } else { perception?.start(); pause.textContent = "Pause sensing"; setPhase("sensing"); setStatus("Sensing resumed."); } });
  mute.addEventListener("click", () => { muted = !muted; audio.setMuted(muted); mute.textContent = muted ? "Unmute" : "Mute"; }); hapticsToggle.addEventListener("click", () => { hapticsEnabled = !hapticsEnabled; if (!hapticsEnabled) haptics.stop(); hapticsToggle.textContent = hapticsEnabled ? "Haptics off" : "Haptics on"; }); calm.addEventListener("click", () => { const reduced = calm.dataset.active !== "true"; calm.dataset.active = String(reduced); calm.textContent = reduced ? "Full motion" : "Calm mode"; light.setReducedMotion(reduced); }); advanced.addEventListener("click", () => { inspectorRoot.dataset.open = inspectorRoot.dataset.open === "true" ? "false" : "true"; }); explain.addEventListener("click", () => { hudRoot.hidden = !hudRoot.hidden; explain.dataset.active = String(!hudRoot.hidden); if (!hudRoot.hidden) hud.render(); });
  breatheBtn.addEventListener("click", () => { breathing = !breathing; breath.hidden = !breathing; breatheBtn.dataset.active = String(breathing); if (!breathing) breathLabel.textContent = ""; });
  shareBtn.addEventListener("click", () => { const url = sceneShareUrl(store.current, location.href); if (navigator.clipboard) void navigator.clipboard.writeText(url).then(() => setStatus("Scene link copied — share your calm.")).catch(() => setStatus("Copy blocked; link is in the address bar.")); else setStatus(url); });
  receiptBtn.addEventListener("click", () => { const receipt = buildReceipt({ durationMs: performance.now() - sessionStart, intent: store.intent, sensed: sensingActive, history: store.history(), overrides, proposalsSeen, proposalsHeld, finalScene: store.current }); downloadText("sense-session.txt", receipt.text); setStatus("Session receipt downloaded."); });
  if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  refreshHero();
}
bootstrap();
