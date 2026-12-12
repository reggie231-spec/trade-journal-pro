import { describe, expect, it } from "vitest";
import { CompensatedSum, compensatedSum } from "../src/numeric";
import { reviewFlags } from "../src/review-flags";
import { buildRoundTrips } from "../src/round-trips";
import { fill } from "./helpers";

describe("numeric aggregation", () => {
  it("retains small contributions across cancellation", () => {
    expect(compensatedSum([1e16, 1, -1e16], (value) => value)).toBe(1);
  });
  it("limits cumulative drift when adding small decimals", () => {
    const sum = new CompensatedSum();
    for (let i = 0; i < 1000; i++) sum.add(0.01);
    expect(sum.value()).toBeCloseTo(10, 12);
  });
});

describe("review prompts", () => {
  const sample = () =>
    buildRoundTrips([
      fill("AAPL", "buy", 1, 100, "2026-01-01T10:00:00Z"),
      fill("AAPL", "sell", 1, 90, "2026-01-01T11:00:00Z"),
    ])[0]!;
  it("reports missing fields and unreviewed status without inventing mistakes", () => {
    expect(reviewFlags(sample()).map((flag) => flag.id)).toEqual([
      "missing-stop",
      "missing-target",
      "unreviewed",
    ]);
  });
  it("flags recorded loss above planned risk without asserting a stop violation", () => {
    const trade = { ...sample(), annotations: { stopLoss: 95, profitTarget: 110, reviewed: true } };
    expect(reviewFlags(trade).map((flag) => flag.id)).toEqual(["loss-above-recorded-risk"]);
  });
  it("does not treat reviewed valid losing trades within planned risk as mistakes", () => {
    const trade = { ...sample(), annotations: { stopLoss: 85, profitTarget: 110, reviewed: true } };
    expect(reviewFlags(trade)).toEqual([]);
  });
});
