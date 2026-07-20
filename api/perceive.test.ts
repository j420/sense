// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler from "./perceive";

const state = vi.hoisted(() => ({ completion: null as unknown }));
vi.mock("openai", () => ({
  default: class {
    chat = { completions: { create: async (): Promise<unknown> => state.completion } };
  }
}));

interface StubReq { method?: string; headers: Record<string, string | string[] | undefined>; body?: unknown; socket?: { remoteAddress?: string }; }
function makeRes() {
  const result: { code: number; body: unknown; headers: Record<string, string> } = { code: 0, body: undefined, headers: {} };
  const res = {
    status(code: number) { result.code = code; return res; },
    json(body: unknown) { result.body = body; },
    setHeader(name: string, value: string) { result.headers[name] = value; }
  };
  return { res, result };
}
const validBody = { frameB64: "abcd", featureText: "motion_energy: 0.1", tier: "luna" as const };
const validCompletion = { choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ schema_version: "1.0.0", seq: 1 }) } }], usage: { total_tokens: 10, prompt_tokens_details: { cached_tokens: 2 } } };
const call = async (req: StubReq) => { const { res, result } = makeRes(); await handler(req as never, res as never); return result; };

const original = { ...process.env };
beforeEach(() => {
  delete process.env.SENSE_PERCEPTION_ENABLED; delete process.env.OPENAI_API_KEY; delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN;
  state.completion = validCompletion;
  // Pin the clock so the per-minute rate-limit window is stable and never straddles a wall-clock minute boundary.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2024-01-01T00:00:30Z"));
});
afterEach(() => { vi.useRealTimers(); process.env = { ...original }; vi.restoreAllMocks(); });

describe("perceive proxy", () => {
  it("rejects non-POST methods", async () => {
    const result = await call({ method: "GET", headers: {} });
    expect(result.code).toBe(405);
  });

  it("rejects malformed request bodies", async () => {
    const result = await call({ method: "POST", headers: {}, body: { frameB64: 123, featureText: "x", tier: "luna" } });
    expect(result.code).toBe(400);
  });

  it("holds (503) when perception is disabled via the kill switch", async () => {
    const result = await call({ method: "POST", headers: {}, body: validBody });
    expect(result.code).toBe(503);
    expect(result.body).toMatchObject({ malformed: true });
  });

  it("fails safe (503) when enabled without an API key", async () => {
    process.env.SENSE_PERCEPTION_ENABLED = "true";
    const result = await call({ method: "POST", headers: { "x-real-ip": "10.0.0.1" }, body: validBody });
    expect(result.code).toBe(503);
  });

  it("returns a spec on the happy path and accepts the sol tier", async () => {
    process.env.SENSE_PERCEPTION_ENABLED = "true";
    process.env.OPENAI_API_KEY = "sk-test";
    const result = await call({ method: "POST", headers: { "x-real-ip": "10.0.0.2" }, body: { ...validBody, tier: "sol" } });
    expect(result.code).toBe(200);
    expect(result.body).toMatchObject({ tier: "sol", spec: { schema_version: "1.0.0" } });
  });

  it("enforces the in-memory rate limit when KV is not configured", async () => {
    process.env.SENSE_PERCEPTION_ENABLED = "true";
    process.env.OPENAI_API_KEY = "sk-test";
    const headers = { "x-real-ip": "10.0.0.99" };
    let last = 0;
    for (let i = 0; i < 20; i += 1) last = (await call({ method: "POST", headers, body: validBody })).code;
    expect(last).toBe(200);
    const blocked = await call({ method: "POST", headers, body: validBody });
    expect(blocked.code).toBe(429);
    expect(blocked.body).toMatchObject({ rateLimited: true });
  });

  it("does not trust the spoofable leftmost X-Forwarded-For entry", async () => {
    process.env.SENSE_PERCEPTION_ENABLED = "true";
    process.env.OPENAI_API_KEY = "sk-test";
    // Rotating the leftmost XFF value must not mint fresh rate-limit buckets: the trusted rightmost hop is fixed.
    const trustedHop = "203.0.113.7";
    let last = 0;
    for (let i = 0; i < 20; i += 1) last = (await call({ method: "POST", headers: { "x-forwarded-for": `spoof-${i}, ${trustedHop}` }, body: validBody })).code;
    expect(last).toBe(200);
    const blocked = await call({ method: "POST", headers: { "x-forwarded-for": `another-spoof, ${trustedHop}` }, body: validBody });
    expect(blocked.code).toBe(429);
  });
});
