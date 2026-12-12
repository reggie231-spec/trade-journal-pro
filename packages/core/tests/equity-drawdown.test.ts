import { describe, expect, it } from "vitest";
import { drawdown, relativeDrawdownCurve, type EquityPoint } from "../src/equity";

const curveOf = (...values: number[]): EquityPoint[] =>
  values.map((cumNetPnl, i) => ({ t: new Date(i * 1000).toISOString(), cumNetPnl }));

describe("independent maximum drawdown", () => {
  it("preserves the larger percentage when a later monetary loss is larger", () => {
    const curve = curveOf(-200, 2000, 1700);
    expect(drawdown(curve, 1000)).toEqual({
      maxDrawdown: 300,
      maxDrawdownPct: 0.2,
      peak: 2000,
    });
  });

  it("preserves the earlier percentage when a later monetary loss is equal", () => {
    // A lower positive base cannot follow a higher running peak, so the earlier
    // loss must retain its higher percentage even after an equal later loss.
    const curve = curveOf(-200, 1000, 800);
    expect(drawdown(curve, 1000).maxDrawdownPct).toBe(0.2);
  });

  it("reports zero percentage on a nonempty curve with a valid base and no losses", () => {
    expect(drawdown(curveOf(0, 100, 200), 1000)).toEqual({
      maxDrawdown: 0,
      maxDrawdownPct: 0,
      peak: 200,
    });
  });

  it("returns null percentage for an empty curve", () => {
    expect(drawdown([], 1000)).toEqual({
      maxDrawdown: 0,
      maxDrawdownPct: null,
      peak: 0,
    });
  });

  it("returns null percentage if no positive equity peak is available", () => {
    expect(drawdown(curveOf(-100, -200), 0)).toEqual({
      maxDrawdown: 200,
      maxDrawdownPct: null,
      peak: 0,
    });
  });

  it("computes percentage after a positive peak becomes available", () => {
    const curve = curveOf(-500, 100, 75);
    expect(drawdown(curve, 0)).toEqual({
      maxDrawdown: 500,
      maxDrawdownPct: 0.25,
      peak: 100,
    });
  });

  it("agrees with the maximum valid point on the underwater chart", () => {
    const curve = curveOf(-200, 2000, 1700, 3000, 2500);
    const values = relativeDrawdownCurve(curve, 1000)
      .map((point) => point.drawdownPct)
      .filter((value): value is number => value !== null);
    expect(drawdown(curve, 1000).maxDrawdownPct).toBe(Math.max(...values));
  });
});
