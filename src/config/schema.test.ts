import { describe, expect, it } from "vitest";
import { SCENE_JSON_SCHEMA } from "./schema";

type JsonObject = {
  additionalProperties?: boolean;
  properties?: Record<string, unknown>;
  required?: readonly string[];
};

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null;
}

function expectClosedAndRequired(value: unknown): void {
  if (!isJsonObject(value) || !value.properties) {
    return;
  }

  expect(value.additionalProperties).toBe(false);
  expect(value.required).toBeDefined();

  for (const [name, child] of Object.entries(value.properties)) {
    expect(value.required).toContain(name);
    expectClosedAndRequired(child);
  }
}

describe("SCENE_JSON_SCHEMA", () => {
  it("closes and requires every object property", () => {
    expect(SCENE_JSON_SCHEMA.strict).toBe(true);
    expectClosedAndRequired(SCENE_JSON_SCHEMA.schema);
  });
});
