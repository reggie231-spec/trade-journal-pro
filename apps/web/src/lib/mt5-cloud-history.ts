import { parseMt5History } from "./mt5-history";

export const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid provider record.");
  return value as Record<string, unknown>;
};
export const number = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("Missing or invalid provider number.");
  return value;
};
const amount = (value: unknown) => value === undefined ? 0 : number(value);
const ticket = (value: unknown): string => {
  if (typeof value !== "string" || !/^[1-9]\d{0,19}$/.test(value)) throw new Error("Invalid provider ticket.");
  return value;
};

export async function readAllPages(read: (offset: number) => Promise<unknown>, max = 100000) {
  const result: Record<string, unknown>[] = [];
  const ids = new Set<string>();
  for (let offset = 0; ; offset += 1000) {
    const page = await read(offset);
    if (!Array.isArray(page) || page.length > 1000) throw new Error("Invalid provider history page.");
    for (const value of page) {
      const row = object(value);
      const id = ticket(row.id);
      if (ids.has(id)) throw new Error("Provider history changed while paging. Retry sync.");
      ids.add(id);
      result.push(row);
      if (result.length > max) throw new Error("History exceeds sync safety limit; no trades saved.");
    }
    if (page.length < 1000) return result;
  }
}

/** Retain all raw records; only actual executions enter the trading P&L engine. */
export function normalizeCloudHistory(login: string, server: string, currency: string, deals: Record<string, unknown>[]) {
  const tradeDeals: Record<string, unknown>[] = [];
  const cash: Record<string, unknown>[] = [];
  const effects: Record<string,string> = {
    DEAL_ENTRY_IN: "in", DEAL_ENTRY_OUT: "out", DEAL_ENTRY_INOUT: "in/out", DEAL_ENTRY_OUT_BY: "out by",
  };
  for (const d of deals) {
    ticket(d.id);
    number(d.profit);
    if (typeof d.time !== "string" || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(d.time) || !Number.isFinite(Date.parse(d.time)))
      throw new Error("Invalid provider deal timestamp.");
    if (d.platform !== "mt5") throw new Error("Provider returned a non-MT5 deal.");
    if (d.type !== "DEAL_TYPE_BUY" && d.type !== "DEAL_TYPE_SELL") {
      if (d.type === "DEAL_TYPE_BUY_CANCELED" || d.type === "DEAL_TYPE_SELL_CANCELED")
        throw new Error("Canceled/corrected trade requires manual reconciliation; nothing saved.");
      cash.push(d); continue;
    }
    tradeDeals.push({
      ticket: d.id, position: ticket(d.positionId), symbol: d.symbol,
      side: d.type === "DEAL_TYPE_BUY" ? "buy" : "sell",
      effect: effects[String(d.entryType)], quantity: number(d.volume), price: number(d.price),
      fee: -(amount(d.commission) + amount(d.swap) + amount(d.fee)), profit: number(d.profit),
      timestamp: new Date(d.time).toISOString(), assetClass: "cfd",
    });
  }
  const history = parseMt5History({ login, server, currency, deals: tradeDeals, ignored: cash.length }, 100000);
  return { history, cash, cashTotal: cash.reduce((sum,d) => sum + number(d.profit) + amount(d.commission) + amount(d.swap) + amount(d.fee), 0) };
}
