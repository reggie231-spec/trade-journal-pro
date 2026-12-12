import { describe, expect, it } from "vitest";
import { parsePlaybookInput } from "../src/lib/playbook-input";

describe("strategy-neutral playbook input", () => {
  it("accepts blank-rule custom strategies without assigning a template", () => {
    expect(parsePlaybookInput({ name: "My setup" }, true)).toEqual({ name: "My setup" });
    expect(parsePlaybookInput({ name: "Other", rules: [] }, true)).toEqual({
      name: "Other",
      rules: [],
    });
  });
  it("deduplicates exact rules without silently renaming existing rules", () => {
    expect(parsePlaybookInput({ rules: ["Entry", "Entry", " Entry "] }, false)).toEqual({
      rules: ["Entry", " Entry "],
    });
  });
  it("rejects invalid names, descriptions and rules", () => {
    for (const value of [
      { name: " " },
      { name: 1 },
      { description: false },
      { rules: "not an array" },
      { rules: [""] },
      { rules: [1] },
    ])
      expect(() => parsePlaybookInput(value, false)).toThrow(RangeError);
    expect(() => parsePlaybookInput({}, true)).toThrow(RangeError);
  });
});
