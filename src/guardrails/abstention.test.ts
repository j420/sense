import { describe, expect, it } from "vitest";
import { AbstentionMachine } from "./abstention";

const good = { abstain: false, confidence: .8, malformed: false, timedOut: false, insufficient: false };
describe("AbstentionMachine", () => {
  it("enters HOLD for every unsafe input and freezes the target", () => {
    for (const input of [{ ...good, abstain: true }, { ...good, confidence: .44 }, { ...good, malformed: true }, { ...good, timedOut: true }, { ...good, insufficient: true }]) {
      const output = new AbstentionMachine().step(input, false); expect(output.state).toBe("HOLD"); expect(output.freezeTarget).toBe(true);
    }
  });
  it("requires two good commits to recover", () => {
    const machine = new AbstentionMachine(); machine.step({ ...good, abstain: true }, false);
    expect(machine.step(good, false).state).toBe("HOLD"); expect(machine.step(good, false).state).toBe("ACTIVE");
  });
  it("backs static HOLD off to four seconds", () => {
    expect(new AbstentionMachine().step({ ...good, insufficient: true }, true).recommendedIntervalMs).toBe(4_000);
  });
});
