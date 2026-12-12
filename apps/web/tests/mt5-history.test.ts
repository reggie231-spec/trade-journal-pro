import { describe, expect, it } from "vitest";
import { parseMt5History } from "../src/lib/mt5-history";
import { buildRoundTrips, type Execution } from "@luxalgo/journal-core";

const deal = (ticket: string, position: string, side: string, effect: string, quantity: number, profit = 0, fee = 0) => ({
  ticket, position, symbol: "XAUUSD", side, effect, quantity, price: 2000,
  fee, profit, timestamp: "2026-01-01T10:00:00.000Z", assetClass: "cfd",
});
const body = (deals: unknown[]) => ({ login: "12345", server: "Test-Demo", currency: "USD", ignored: 2, deals });
const trips = (deals: unknown[]) => buildRoundTrips(parseMt5History(body(deals)).rows.map((row): Execution => ({
  ...row, id: row.importMetadata!.id, accountId: "a", source: "sync",
})));

describe("MT5 bridge deal history", () => {
  it("preserves broker profit and signed costs across partial exits", () => {
    const rows = [
      deal("1", "10", "buy", "in", 2, 0, 3),
      deal("2", "10", "sell", "out", 1, 40, -2),
      deal("3", "10", "sell", "out", 1, -10, 1),
    ];
    const [trade] = trips(rows.reverse());
    expect(trade).toMatchObject({ status: "win", grossPnl: 30, fees: 2, netPnl: 28, quantity: 2 });
    expect(trade?.peakOpenQuantity).toBe(2);
  });
  it("keeps simultaneous opposite positions separate", () => {
    const result = trips([
      deal("1", "10", "buy", "in", 1), deal("2", "20", "sell", "in", 1),
      deal("3", "10", "sell", "out", 1, 20), deal("4", "20", "buy", "out by", 1, -5),
    ]);
    expect(result).toHaveLength(2);
    expect(result.map((t) => t.netPnl).sort((a,b) => a-b)).toEqual([-5,20]);
  });
  it("handles netting reversal using reported closing profit", () => {
    const result = trips([
      deal("1", "10", "buy", "in", 1),
      deal("2", "10", "sell", "in/out", 2, 20, 4),
      deal("3", "10", "buy", "out", 1, 30, 1),
    ]);
    expect(result.map((t) => t.netPnl)).toEqual([18,27]);
  });
  it("rejects orphan exits, duplicate tickets, invalid timestamps and nonfinite fields", () => {
    for (const rows of [
      [deal("1", "10", "sell", "out", 1, 10)],
      [deal("1", "10", "buy", "in", 1), deal("1", "10", "sell", "out", 1)],
      [{ ...deal("1", "10", "buy", "in", 1), timestamp: "2026-01-01T10:00:00" }],
      [{ ...deal("1", "10", "buy", "in", 1), fee: Infinity }],
      [deal("1", "10", "buy", "in", 1), deal("2", "10", "sell", "out", 2)],
    ]) expect(() => parseMt5History(body(rows))).toThrow(RangeError);
  });
  it("accepts empty history and leaves open positions open", () => {
    expect(parseMt5History(body([])).rows).toEqual([]);
    expect(trips([deal("1", "10", "buy", "in", 1)])[0]?.status).toBe("open");
  });
});
