import type { ImportedExecution } from "@luxalgo/journal-importers";

export interface Mt5History {
  login: string;
  server: string;
  currency: string;
  rows: ImportedExecution[];
  ignored: number;
}

const fail = (message: string): never => { throw new RangeError(message); };
const digits = (value: unknown): value is string => typeof value === "string" && /^[1-9]\d{0,19}$/.test(value);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return fail("Invalid MT5 data.");
  return value as Record<string, unknown>;
};

/** Full deal snapshot, not an incremental statement. Reject incomplete positions. */
export function parseMt5History(value: unknown, maxDeals = 20000): Mt5History {
  const body = object(value);
  const { login, server, currency, deals, ignored } = body;
  if (!digits(login) || typeof server !== "string" || !server.trim() || server.length > 200 ||
      typeof currency !== "string" || !/^[A-Z]{3,8}$/.test(currency) ||
      !Array.isArray(deals) || deals.length > maxDeals ||
      typeof ignored !== "number" || !Number.isSafeInteger(ignored) || ignored < 0)
    return fail("Invalid MT5 account or deal snapshot; safety limit exceeded.");
  const seen = new Set<string>();
  const parsed = deals.map((item) => {
    const d = object(item);
    const { ticket, position, symbol, side, effect, quantity, price, fee, profit, timestamp, assetClass } = d;
    if (!digits(ticket) || !digits(position) || seen.has(ticket) ||
        typeof symbol !== "string" || !symbol.trim() || symbol.length > 100 || /[\u0000-\u001f]/.test(symbol) ||
        (side !== "buy" && side !== "sell") ||
        (effect !== "in" && effect !== "out" && effect !== "in/out" && effect !== "out by") ||
        !finite(quantity) || quantity <= 1e-9 || !finite(price) || !finite(fee) || !finite(profit) ||
        typeof timestamp !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(timestamp) ||
        !Number.isFinite(Date.parse(timestamp)) ||
        (assetClass !== "forex" && assetClass !== "cfd"))
      return fail("Invalid or duplicated MT5 deal.");
    if (effect === "in" && profit !== 0) return fail("Opening deal has unexpected reported profit.");
    seen.add(ticket);
    return { ticket, position, symbol, side: side as "buy" | "sell", effect, quantity, price, fee, profit, timestamp, assetClass: assetClass as "forex" | "cfd" };
  });
  parsed.sort((a,b) => a.timestamp.localeCompare(b.timestamp) ||
    (BigInt(a.ticket) < BigInt(b.ticket) ? -1 : BigInt(a.ticket) > BigInt(b.ticket) ? 1 : 0));
  const held = new Map<string, { symbol: string; quantity: number }>();
  const rows: ImportedExecution[] = [];
  for (const [order, d] of parsed.entries()) {
    const old = held.get(d.position);
    if (old && old.symbol !== d.symbol) return fail("Position changes symbol in MT5 history.");
    const previous = old?.quantity ?? 0;
    const delta = d.quantity * (d.side === "buy" ? 1 : -1);
    const next = previous + delta;
    const sameSide = previous * delta > 0;
    const opposite = previous * delta < 0;
    if (
      (d.effect === "in" && Math.abs(previous) > 1e-9 && !sameSide) ||
      ((d.effect === "out" || d.effect === "out by") && (!opposite || Math.abs(delta) > Math.abs(previous) + 1e-9)) ||
      (d.effect === "in/out" && (!opposite || Math.abs(delta) <= Math.abs(previous) + 1e-9)) ||
      !Number.isFinite(next)
    ) return fail("Incomplete or inconsistent MT5 position history. Include all opening deals.");
    held.set(d.position, { symbol: d.symbol, quantity: Math.abs(next) <= 1e-9 ? 0 : next });
    rows.push({
      symbol: d.symbol,
      side: d.side,
      quantity: d.quantity,
      price: d.price,
      fee: d.fee,
      executedAt: d.timestamp,
      assetClass: d.assetClass,
      importMetadata: {
        id: "mt5:" + d.ticket,
        group: "mt5-position:" + d.position,
        order,
        preserveFee: true,
        ...(d.effect === "in" ? {} : { reportedGrossPnl: d.profit }),
      },
    });
  }
  return { login, server, currency, rows, ignored };
}
