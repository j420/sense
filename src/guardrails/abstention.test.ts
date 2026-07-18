import { describe, it } from "vitest";

describe("AbstentionMachine transitions (human implementation pending)", () => {
  it.todo("enters HOLD when a proposal sets abstain to true");
  it.todo("enters HOLD when confidence is below CONF_MIN (0.45)");
  it.todo("enters HOLD for malformed, refused, or timed-out model output");
  it.todo("enters HOLD when FusionFeatures reports insufficient local signal");
  it.todo("freezes the last committed target throughout HOLD");
  it.todo("requires RECOVER_N (2) consecutive good commits before returning ACTIVE");
  it.todo("recommends a four-second interval for persistent HOLD with a static scene");
});
