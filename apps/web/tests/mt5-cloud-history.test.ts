import { describe, expect, it } from "vitest";
import { normalizeCloudHistory, readAllPages } from "../src/lib/mt5-cloud-history";

const deal = (id: string, patch: Record<string, unknown> = {}) => ({
  id, platform: "mt5", type: "DEAL_TYPE_BUY", entryType: "DEAL_ENTRY_IN",
  positionId: "12", symbol: "XAUUSD", volume: 0.1, price: 2100, commission: -1,
  swap: 0, fee: -0.2, profit: 0, time: "2026-01-01T00:00:00.000Z", ...patch,
});
describe("MT5 cloud completeness", () => {
  it("paginates past a full page and preserves large string tickets", async () => {
    const rows = Array.from({ length: 1000 }, (_, i) => ({ id: String(10000000000000000n + BigInt(i)) }));
    const seen: number[] = [];
    const result = await readAllPages(async (offset) => { seen.push(offset); return offset === 0 ? rows : [{ id: "20000000000000000" }]; });
    expect(seen).toEqual([0,1000]);
    expect(result).toHaveLength(1001);
  });
  it("rejects overlapping pages and fails instead of truncating at a cap", async () => {
    const rows = Array.from({length:1000},(_,i)=>({id:String(i+1)}));
    await expect(readAllPages(async()=>rows)).rejects.toThrow("changed");
    await expect(readAllPages(async()=>rows,999)).rejects.toThrow("safety limit");
  });
  it("separates deposits and preserves fees, swap and reported gross profit", () => {
    const result = normalizeCloudHistory("1","Broker","USD",[
      deal("1"),deal("2",{type:"DEAL_TYPE_SELL",entryType:"DEAL_ENTRY_OUT",profit:50,swap:-2}),
      deal("3",{type:"DEAL_TYPE_BALANCE",profit:100,commission:0,fee:0}),
    ]);
    expect(result.cashTotal).toBe(100);
    expect(result.history.rows).toHaveLength(2);
    expect(result.history.rows[1]?.fee).toBeCloseTo(3.2);
    expect(result.history.rows[1]?.importMetadata?.reportedGrossPnl).toBe(50);
  });
  it("does not silently journal canceled trades or missing entry histories", () => {
    expect(()=>normalizeCloudHistory("1","Broker","USD",[deal("1",{type:"DEAL_TYPE_BUY_CANCELED"})])).toThrow("reconciliation");
    expect(()=>normalizeCloudHistory("1","Broker","USD",[deal("2",{type:"DEAL_TYPE_SELL",entryType:"DEAL_ENTRY_OUT",profit:50})])).toThrow("Incomplete");
  });
});
