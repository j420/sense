import OpenAI from "openai";
import { perceptionPrompt } from "../config/prompt";
import { SCENE_JSON_SCHEMA, type SceneSpec } from "../config/schema";

export type ModelTier = "luna" | "terra" | "sol";
export interface PerceiveResult { spec?: SceneSpec; malformed: boolean; timedOut: boolean; aborted: boolean; tier: ModelTier; usage?: { cached: number; total: number }; }

function isSceneSpec(value: unknown): value is SceneSpec {
  return typeof value === "object" && value !== null && "schema_version" in value && "mood" in value && "music" in value && "light" in value && "haptic" in value && "spatial" in value;
}

export class OpenAIClient {
  constructor(private readonly client: OpenAI, private readonly promptCacheKey = "sense-perception-v1") {}
  async perceive(frameB64: string, featureText: string, tier: ModelTier, signal: AbortSignal): Promise<PerceiveResult> {
    try {
      const response = await this.client.chat.completions.create({ model: `gpt-5.6-${tier}`, messages: [{ role: "system", content: perceptionPrompt }, { role: "user", content: [{ type: "text", text: featureText }, { type: "image_url", image_url: { url: `data:image/jpeg;base64,${frameB64}`, detail: "low" } }] }], response_format: { type: "json_schema", json_schema: SCENE_JSON_SCHEMA }, prompt_cache_key: this.promptCacheKey }, { signal });
      const message = response.choices[0]?.message;
      if (response.choices[0]?.finish_reason === "length" || message?.refusal || !message?.content) return { malformed: true, timedOut: false, aborted: false, tier };
      let parsed: unknown; try { parsed = JSON.parse(message.content); } catch { return { malformed: true, timedOut: false, aborted: false, tier }; }
      if (!isSceneSpec(parsed)) return { malformed: true, timedOut: false, aborted: false, tier };
      const base: PerceiveResult = { spec: parsed, malformed: false, timedOut: false, aborted: false, tier };
      if (response.usage) base.usage = { cached: response.usage.prompt_tokens_details?.cached_tokens ?? 0, total: response.usage.total_tokens };
      return base;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return { malformed: false, timedOut: false, aborted: true, tier };
      return { malformed: true, timedOut: false, aborted: false, tier };
    }
  }
}
export function createOpenAIClient(apiKey: string | undefined): OpenAIClient { return new OpenAIClient(new OpenAI({ apiKey, dangerouslyAllowBrowser: true })); }
