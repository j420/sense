import type { SceneSpec } from "../config/schema";

export type ModelTier = "luna" | "terra" | "sol";
export interface PerceiveResult {
  spec?: SceneSpec;
  malformed: boolean;
  timedOut: boolean;
  aborted: boolean;
  rateLimited: boolean;
  tier: ModelTier;
  usage?: { cached: number; total: number };
}

/** Browser client: provider secrets and schema enforcement live in the same-origin proxy. */
export class PerceptionProxyClient {
  constructor(private readonly endpoint = "/api/perceive") {}

  async perceive(frameB64: string, featureText: string, tier: ModelTier, signal: AbortSignal): Promise<PerceiveResult> {
    try {
      const response = await fetch(this.endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ frameB64, featureText, tier }),
        signal
      });
      if (response.status === 429) return result(tier, { rateLimited: true });
      if (!response.ok) return result(tier, { timedOut: response.status === 504, malformed: true });
      const body: unknown = await response.json();
      return isResult(body) ? body : result(tier, { malformed: true });
    } catch (error) {
      if (signal.aborted || (error instanceof DOMException && error.name === "AbortError")) return result(tier, { aborted: true });
      return result(tier, { malformed: true });
    }
  }
}

function result(tier: ModelTier, flags: Partial<Omit<PerceiveResult, "tier">>): PerceiveResult {
  return { tier, malformed: false, timedOut: false, aborted: false, rateLimited: false, ...flags };
}
function isResult(value: unknown): value is PerceiveResult {
  return typeof value === "object" && value !== null && "tier" in value && "malformed" in value && "timedOut" in value && "aborted" in value && "rateLimited" in value;
}
export function createOpenAIClient(): PerceptionProxyClient { return new PerceptionProxyClient(); }
