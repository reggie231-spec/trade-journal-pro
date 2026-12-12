import { describe, expect, it } from "vitest";
import { compareTradeScenario } from "../src/scenario";
import { buildRoundTrips } from "../src/round-trips";
import { fill } from "./helpers";

const sample = () => {
  const trades = buildRoundTrips([
    fill("A", "buy", 1, 100, "2026-01-01T10:00:00Z"),
    fill("A", "sell", 1, 120, "2026-01-01T11:00:00Z"),
    fill("B", "buy", 1, 100, "2026-01-02T10:00:00Z"),
    fill("B", "sell", 1, 90, "2026-01-02T11:00:00Z"),
    fill("C", "buy", 1, 100, "2026-01-03T10:00:00Z"),
  ]);
  return trades.map((trade) =>
    trade.symbol === "B" ? { ...trade, annotations: { mistakes: ["chased"] } } : trade,
  );
};

describe("retrospective what-if scenarios", () => {
  it("excludes selected mistakes without mutating the original trades", () => {
    const trades = sample();
    const before = JSON.stringify(trades);
    const result = compareTradeScenario(trades, { excludedMistakes: ["chased"] });
    expect(result.baseline.netPnl).toBe(10);
    expect(result.scenario.netPnl).toBe(20);
    expect(result.excludedTrades).toBe(1);
    expect(result.scenario.maxDrawdown).toBe(0);
    expect(JSON.stringify(trades)).toBe(before);
  });

  it("applies additional cost and recalculates realized outcome rates", () => {
    const result = compareTradeScenario(sample(), { extraCostPerTrade: 20 });
    expect(result.scenario.netPnl).toBe(-30);
    expect(result.scenario.positiveRate).toBe(0);
    expect(result.scenario.maxDrawdown).toBe(30);
  });

  it("excludes open and invalid records", () => {
    const trades = sample();
    const result = compareTradeScenario([...trades, { ...trades[0]!, netPnl: NaN }]);
    expect(result.baseline.trades).toBe(2);
    expect(result.invalidTrades).toBe(1);
  });

  it("rejects invalid scenario inputs", () => {
    expect(() => compareTradeScenario(sample(), { extraCostPerTrade: -1 })).toThrow(RangeError);
    expect(() => compareTradeScenario(sample(), { extraCostPerTrade: Infinity })).toThrow(
      RangeError,
    );
  });
});
