import { describe, expect, it } from "vitest";
import { parseResearchCsv, runResearchBacktest, type BacktestOptions } from "../src/backtest";

const data = [
  "timestamp,open,high,low,close",
  "2026-01-01T00:00:00Z,100,102,98,100",
  "2026-01-01T01:00:00Z,100,106,99,105",
  "2026-01-01T02:00:00Z,110,112,104,108",
  "2026-01-01T03:00:00Z,108,109,96,97",
  "2026-01-01T04:00:00Z,95,99,90,92",
].join("\n");
const options: BacktestOptions = {
  rule: "breakout",
  lookback: 1,
  direction: "both",
  quantity: 1,
  costPerFill: 1,
};

describe("candle research backtest", () => {
  it("uses next-open fills, reverses, and deducts costs", () => {
    const result = runResearchBacktest(parseResearchCsv(data), options);
    expect(result.closedTrades).toBe(2);
    expect(result.trades[0]).toMatchObject({ entry: 110, exit: 95, netPnl: -17 });
    expect(result.trades[1]).toMatchObject({ entry: 95, exit: 92, netPnl: 1 });
    expect(result.netPnl).toBe(-16);
    expect(result.maxRealizedDrawdown).toBe(17);
  });

  it("does not enter a prohibited side", () => {
    const result = runResearchBacktest(parseResearchCsv(data), { ...options, direction: "long" });
    expect(result.closedTrades).toBe(1);
    expect(result.netPnl).toBe(-17);
  });

  it("does not trade a signal on the last candle", () => {
    const result = runResearchBacktest(parseResearchCsv(data).slice(0, 2), options);
    expect(result.closedTrades).toBe(0);
    expect(result.winRate).toBeNull();
  });

  it("rejects missing timezone, invalid OHLC, and reversed time order", () => {
    expect(() => parseResearchCsv(data.replace("00:00:00Z", "00:00:00"))).toThrow(RangeError);
    expect(() => parseResearchCsv(data.replace("100,102,98,100", "100,90,98,100"))).toThrow(
      RangeError,
    );
    expect(() => runResearchBacktest(parseResearchCsv(data).reverse(), options)).toThrow(
      RangeError,
    );
  });

  it("skips candles that sweep both sides in range-reentry mode", () => {
    const candles = parseResearchCsv(data).slice(0, 3);
    candles[1] = { ...candles[1]!, high: 110, low: 90, close: 100 };
    expect(runResearchBacktest(candles, { ...options, rule: "range-reentry" }).closedTrades).toBe(0);
  });

  it("rejects invalid quantity, lookback and negative cost", () => {
    for (const patch of [{ quantity: 0 }, { lookback: 0 }, { costPerFill: -1 }])
      expect(() => runResearchBacktest(parseResearchCsv(data), { ...options, ...patch })).toThrow(
        RangeError,
      );
  });
});
