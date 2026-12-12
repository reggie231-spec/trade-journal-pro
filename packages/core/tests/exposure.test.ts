import { describe, expect, it } from "vitest";
import { buildRoundTrips } from "../src/round-trips";
import { peakFixedStopRisk } from "../src/exposure";
import { fill } from "./helpers";

describe("execution-level position exposure", () => {
  it("distinguishes cumulative entry size from peak open size", () => {
    const [trade] = buildRoundTrips([
      fill("AAPL", "buy", 2, 100, "2026-01-01T10:00:00Z"),
      fill("AAPL", "sell", 1, 105, "2026-01-01T11:00:00Z"),
      fill("AAPL", "buy", 1, 100, "2026-01-01T12:00:00Z"),
      fill("AAPL", "sell", 2, 110, "2026-01-01T13:00:00Z"),
    ]);
    expect(trade!.quantity).toBe(3);
    expect(trade!.peakOpenQuantity).toBe(2);
    expect(trade!.positionExposure?.map((p) => p.openQuantity)).toEqual([2, 1, 2]);
    expect(peakFixedStopRisk({ ...trade!, annotations: { stopLoss: 95 } })).toBe(10);
    expect(trade!.netPnl).toBe(25);
  });

  it("uses remaining lot cost basis after a partial exit", () => {
    const executions = [
      fill("AAPL", "buy", 1, 100, "2026-01-01T10:00:00Z"),
      fill("AAPL", "buy", 1, 120, "2026-01-01T11:00:00Z"),
      fill("AAPL", "sell", 1, 130, "2026-01-01T12:00:00Z"),
      fill("AAPL", "buy", 1, 125, "2026-01-01T13:00:00Z"),
    ];
    const expected = { fifo: 55, lifo: 35, wavg: 45 };
    for (const method of ["fifo", "lifo", "wavg"] as const) {
      const [trade] = buildRoundTrips(executions, { method });
      expect(trade!.peakOpenQuantity).toBe(2);
      expect(peakFixedStopRisk({ ...trade!, annotations: { stopLoss: 95 } })).toBe(
        expected[method],
      );
    }
  });

  it("resets exposure at a reversal and scales short risk by the multiplier", () => {
    const [long, short] = buildRoundTrips(
      [
        fill("ES", "buy", 2, 100, "2026-01-01T10:00:00Z"),
        fill("ES", "sell", 5, 110, "2026-01-01T11:00:00Z"),
      ],
      { multipliers: { ES: 50 } },
    );
    expect(long!.peakOpenQuantity).toBe(2);
    expect(short!.peakOpenQuantity).toBe(3);
    expect(short!.positionExposure).toHaveLength(1);
    expect(peakFixedStopRisk({ ...short!, annotations: { stopLoss: 115 } })).toBe(750);
  });

  it("can skip snapshots during database materialization without changing trade facts", () => {
    const executions = [
      fill("AAPL", "buy", 2, 100, "2026-01-01T10:00:00Z"),
      fill("AAPL", "sell", 2, 105, "2026-01-01T11:00:00Z"),
    ];
    const [withExposure] = buildRoundTrips(executions);
    const [withoutExposure] = buildRoundTrips(executions, { captureExposure: false });
    expect(withoutExposure?.positionExposure).toBeUndefined();
    expect(withoutExposure?.peakOpenQuantity).toBeUndefined();
    const { positionExposure, peakOpenQuantity, ...facts } = withExposure!;
    expect(withoutExposure).toEqual(facts);
  });

  it("does not invent exposure for legacy trades or missing stop data", () => {
    const [trade] = buildRoundTrips([
      fill("AAPL", "buy", 1, 100, "2026-01-01T10:00:00Z"),
    ]);
    expect(peakFixedStopRisk(trade!)).toBeNull();
    expect(
      peakFixedStopRisk({
        ...trade!,
        positionExposure: undefined,
        annotations: { stopLoss: 95 },
      }),
    ).toBeNull();
    expect(peakFixedStopRisk({ ...trade!, annotations: { stopLoss: 105 } })).toBe(0);
    expect(peakFixedStopRisk({ ...trade!, annotations: { stopLoss: Infinity } })).toBeNull();
    expect(
      peakFixedStopRisk({ ...trade!, assetClass: "forex", annotations: { stopLoss: 95 } }),
    ).toBeNull();
  });
});
