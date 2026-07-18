# AGENTS.md — SENSE Engine

## What this is
Phone-native cross-modal sensory-regulation web app for OpenAI Build Week 2026
("Apps for Your Life"). Target: Android Chrome only, HTTPS static deploy.
Thesis: "the model proposes, deterministic rules dispose, the human decides, the engine holds."

## Stack (pinned — do not upgrade or swap)
- TypeScript (strict), Vite, Tone.js v15, Vitest. No frameworks (no React/Vue).
- OpenAI JS SDK, Chat Completions API, model family gpt-5.6 (luna default).
- No backend. API key injected at build via Vite env for the demo only.

## Commands (exact)
- Install: `npm install`
- Dev: `npm run dev`
- Typecheck: `npm run typecheck`   # tsc --noEmit ; MUST pass before done
- Lint: `npm run lint`
- Test: `npm run test`             # vitest run
- Build: `npm run build`

## Architecture (two tiers + a guardrail layer between them)
- Tier 1 PERCEPTION (~1Hz): camera frame + local sensor fusion + weather -> GPT-5.6 -> SceneSpec.
- GUARDRAIL LAYER (deterministic, HUMAN-OWNED): validate->clamp->enum-snap->abstain-gate
  ->per-field rate-limit->hysteresis/dwell->deadband->pin/override.
- Tier 2 RENDER (machine speed, never blocks on network): audio, light field, haptics, spatial.
- SPEC STORE is the single source of truth. Data flows ONE way:
  sensors->perception->guardrails->target->interpolator->current->renderers.
  NOTHING writes `current` except the interpolator.

## HUMAN-OWNED — do NOT modify, generate, or "improve" these files
- src/guardrails/guardrails.ts        (rate limits, clamps, deadband, hysteresis)
- src/guardrails/abstention.ts        (ACTIVE/HOLD state machine)
- The valence/arousal->synthesis MAPPING inside src/render/audioEngine.ts
If a task seems to need changes here, STOP and ask. These are the novel core.

## Non-negotiable constraints
- Perception loop: self-scheduling setTimeout ONLY (never setInterval). Exactly ONE
  in-flight request. AbortController ~2500ms timeout. Backpressure: next capture only
  after previous settles. Abort-on-supersede when a motion spike makes the frame stale.
- Vision: image detail:"low", 512px longest edge, JPEG q0.6, base64 data URI.
- Structured Outputs strict:true. Ranges are NOT enforced by strict mode — guardrails clamp.
- Audio: never set AudioParams directly. Always rampTo/linearRampTo/setTargetAtTime,
  2-4s crossfades; discrete changes (key) only at bar boundaries; Limiter(-1) on master.
- Abstention is architecture, not failure. On HOLD, keep rendering last committed spec.

## Testing rules
- Unit-test pure logic (guardrails, abstention, interpolate, fusion) with no mocks.
- Use vi.useFakeTimers() for the loop and dwell timers; mock 'tone' and Web Audio.

## Review guidelines
- Follow code_review.md. Flag correctness, range/enum violations, direct AudioParam
  sets, setInterval usage, and any write to `current` outside the interpolator.

## Before you finish any task
Run typecheck + lint + the smallest relevant test. Report commands and results.
Never announce "done" without showing green output. Do not refactor working code.
