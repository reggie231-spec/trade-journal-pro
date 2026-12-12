import { describe, expect, it } from "vitest";
import { computeEdgeEvidence, winRateInterval } from "../src/edge-evidence";

describe("win rate evidence", () => {
  it("returns null for an empty or invalid sample", () => {
    expect(winRateInterval(0, 0)).toBeNull();
    expect(winRateInterval(6, 5)).toBeNull();
    expect(winRateInterval(-1, 5)).toBeNull();
    expect(winRateInterval(1.5, 5)).toBeNull();
    expect(winRateInterval(1, 3.5)).toBeNull();
    expect(winRateInterval(1, Infinity)).toBeNull();
    expect(winRateInterval(NaN, 3)).toBeNull();
  });

  it("matches the Wilson interval for four wins in five trades", () => {
    const interval = winRateInterval(4, 5)!;
    expect(interval.estimate).toBe(0.8);
    expect(interval.lower).toBeCloseTo(0.3755346, 6);
    expect(interval.upper).toBeCloseTo(0.9637759, 6);
  });

  it("matches the Wilson interval for 325 wins in 500 trades", () => {
    const interval = winRateInterval(325, 500)!;
    expect(interval.estimate).toBe(0.65);
    expect(interval.lower).toBeCloseTo(0.60719, 4);
    expect(interval.upper).toBeCloseTo(0.69052, 4);
  });

  it("does not claim certainty after an all-win or all-loss sample", () => {
    const allWins = winRateInterval(5, 5)!;
    const allLosses = winRateInterval(0, 5)!;
    expect(allWins.upper).toBe(1);
    expect(allWins.lower).toBeLessThan(1);
    expect(allLosses.lower).toBe(0);
    expect(allLosses.upper).toBeGreaterThan(0);
  });

  it("narrows the interval at the same observed win rate with more trades", () => {
    const small = winRateInterval(4, 5)!;
    const large = winRateInterval(80, 100)!;
    expect(large.upper - large.lower).toBeLessThan(small.upper - small.lower);
  });

  it("includes breakevens in the denominator and keeps observed expectancy separate", () => {
    const evidence = computeEdgeEvidence({ wins: 4, closedTrades: 5, expectancy: -10 });
    expect(evidence.closedTrades).toBe(5);
    expect(evidence.winRate95?.estimate).toBe(0.8);
    expect(evidence.observedExpectancy).toBe(-10);
  });

  it("does not report invalid or empty-sample expectancy", () => {
    expect(
      computeEdgeEvidence({ wins: 4, closedTrades: 5, expectancy: Infinity }).observedExpectancy,
    ).toBeNull();
    expect(
      computeEdgeEvidence({ wins: 0, closedTrades: 0, expectancy: 0 }).observedExpectancy,
    ).toBeNull();
  });
});
