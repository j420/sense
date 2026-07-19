import { afterEach, describe, expect, it, vi } from "vitest";
import { PerceptionProxyClient } from "./openaiClient";

describe("PerceptionProxyClient", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("normalizes proxy rate limits without exposing a provider key", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await new PerceptionProxyClient("/api/perceive").perceive("frame", "features", "luna", new AbortController().signal);
    expect(result.rateLimited).toBe(true);
    expect(fetchMock.mock.calls[0]?.[1]?.credentials).toBe("same-origin");
  });
});
