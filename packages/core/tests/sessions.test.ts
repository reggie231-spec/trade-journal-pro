import { describe, expect, it } from "vitest";
import { buildRoundTrips } from "../src/round-trips";
import {
  matchingTradingWindows,
  summarizeTradingWindows,
  type TradingWindow,
} from "../src/sessions";
import { fill } from "./helpers";

describe("timezone-aware trading windows", () => {
  it("moves the London opening time with British daylight saving", () => {
    expect(matchingTradingWindows("2026-01-05T07:00:00Z")).not.toContain("london");
    expect(matchingTradingWindows("2026-01-05T08:00:00Z")).toContain("london");
    expect(matchingTradingWindows("2026-07-06T07:00:00Z")).toContain("london");
  });

  it("handles the different US and UK daylight-saving transition dates", () => {
    expect(matchingTradingWindows("2026-03-09T12:00:00Z")).toContain("new-york");
    expect(matchingTradingWindows("2026-03-09T07:30:00Z")).not.toContain("london");
    expect(matchingTradingWindows("2026-01-05T12:00:00Z")).not.toContain("new-york");
  });

  it("returns multiple matches during a session overlap and excludes weekends", () => {
    expect(matchingTradingWindows("2026-07-06T13:00:00Z")).toEqual(["london", "new-york"]);
    expect(matchingTradingWindows("2026-07-05T13:00:00Z")).toEqual([]);
  });

  it("supports fixed Nigerian time windows and half-open boundaries", () => {
    const windows: TradingWindow[] = [
      { id: "crt", label: "CRT", timeZone: "Africa/Lagos", start: "08:00", end: "08:30" },
    ];
    expect(matchingTradingWindows("2026-01-05T07:00:00Z", windows)).toEqual(["crt"]);
    expect(matchingTradingWindows("2026-07-06T07:29:59Z", windows)).toEqual(["crt"]);
    expect(matchingTradingWindows("2026-07-06T07:30:00Z", windows)).toEqual([]);
    expect(matchingTradingWindows("2026-07-06T07:00:00", windows)).toEqual([]);
  });

  it("attributes overnight windows to their local start weekday", () => {
    const windows: TradingWindow[] = [
      {
        id: "overnight",
        label: "Overnight",
        timeZone: "Africa/Lagos",
        start: "23:00",
        end: "02:00",
        weekdays: ["Fri"],
      },
    ];
    expect(matchingTradingWindows("2026-07-03T23:30:00Z", windows)).toEqual(["overnight"]);
    expect(matchingTradingWindows("2026-07-04T01:00:00Z", windows)).toEqual([]);
    expect(matchingTradingWindows("2026-07-04T23:30:00Z", windows)).toEqual([]);
  });

  it("rejects invalid clocks, timezones and duplicate ids", () => {
    const window: TradingWindow = {
      id: "x",
      label: "X",
      timeZone: "UTC",
      start: "08:00",
      end: "09:00",
    };
    expect(() => matchingTradingWindows("2026-07-06T08:00:00Z", [window, window])).toThrow(
      RangeError,
    );
    expect(() =>
      matchingTradingWindows("2026-07-06T08:00:00Z", [{ ...window, start: "24:00" }]),
    ).toThrow(RangeError);
    expect(() =>
      matchingTradingWindows("2026-07-06T08:00:00Z", [{ ...window, timeZone: "Not/AZone" }]),
    ).toThrow(RangeError);
  });

  it("summarizes closed trades and supports entry versus exit grouping", () => {
    const trades = buildRoundTrips([
      fill("EURUSD", "buy", 1, 100, "2026-07-06T07:00:00Z"),
      fill("EURUSD", "sell", 1, 120, "2026-07-06T13:00:00Z"),
      fill("GBPUSD", "buy", 1, 100, "2026-07-06T07:15:00Z"),
      fill("GBPUSD", "sell", 1, 90, "2026-07-06T14:00:00Z"),
      fill("BTCUSD", "buy", 1, 100, "2026-07-06T07:15:00Z"),
    ]);
    const entry = summarizeTradingWindows(trades);
    expect(entry.find((row) => row.id === "london")).toMatchObject({
      closedTrades: 2,
      netPnl: 10,
      winRate: 0.5,
      expectancy: 5,
      profitFactor: 2,
    });
    expect(entry.find((row) => row.id === "new-york")?.closedTrades).toBe(0);
    const exit = summarizeTradingWindows(trades, undefined, "exit");
    expect(exit.find((row) => row.id === "new-york")?.closedTrades).toBe(2);
    expect(exit.find((row) => row.id === "london")?.closedTrades).toBe(2);
    const invalid = summarizeTradingWindows([...trades, { ...trades[0]!, netPnl: Infinity }]);
    expect(invalid.find((row) => row.id === "london")?.excludedInvalidTrades).toBe(1);
  });
});
