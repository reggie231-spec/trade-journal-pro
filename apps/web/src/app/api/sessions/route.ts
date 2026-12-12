import {
  DEFAULT_TRADING_WINDOWS,
  readFilters,
  summarizeTradingWindows,
  validateTradingWindow,
  winRateInterval,
  type TradingWindow,
} from "@luxalgo/journal-core";
import { accounts, db } from "@/db";
import { SESSION_ZONES } from "@/lib/session-zones";
import { handler, ok, RequestError } from "@/server/api";
import { currencyProjection } from "@/server/currency-conversion";
import { getCurrencyConversion } from "@/server/settings";
import { queryTrades } from "@/server/trades-query";

export const GET = handler((request: Request) => {
  const params = new URL(request.url).searchParams;
  const timestamp = params.get("sessionTimestamp") ?? "entry";
  if (timestamp !== "entry" && timestamp !== "exit")
    throw new RequestError("Choose entry or exit time.");

  const windows: TradingWindow[] = [...DEFAULT_TRADING_WINDOWS];
  const start = params.get("sessionStart");
  const end = params.get("sessionEnd");
  const zone = params.get("sessionZone");
  if (start !== null || end !== null || zone !== null) {
    if (!start || !end || !zone || !SESSION_ZONES.some((choice) => choice.id === zone))
      throw new RequestError("Choose a valid custom time window and timezone.");
    const custom: TradingWindow = {
      id: "custom",
      label: "Custom key time",
      timeZone: zone,
      start,
      end,
    };
    try {
      validateTradingWindow(custom);
    } catch (error) {
      if (error instanceof RangeError) throw new RequestError(error.message);
      throw error;
    }
    windows.push(custom);
  }

  const filters = readFilters(params);
  const { trades } = queryTrades(filters);
  const selectedIds = filters.accounts?.split(",").map((id) => id.trim());
  const selected = db
    .select()
    .from(accounts)
    .all()
    .filter((account) => !selectedIds || selectedIds.includes(account.id));
  const projection = currencyProjection(trades, selected, getCurrencyConversion());
  return ok({
    currencyScope: projection.scope,
    timestamp,
    windows,
    rows: projection.scope.monetary
      ? summarizeTradingWindows(projection.trades, windows, timestamp).map((row) => ({
          ...row,
          winRate95: winRateInterval(row.wins, row.closedTrades),
        }))
      : [],
  });
});
