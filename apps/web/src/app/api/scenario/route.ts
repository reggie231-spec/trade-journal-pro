import { compareTradeScenario, readFilters } from "@luxalgo/journal-core";
import { accounts, db } from "@/db";
import { handler, ok, RequestError } from "@/server/api";
import { currencyProjection } from "@/server/currency-conversion";
import { getCurrencyConversion } from "@/server/settings";
import { queryTrades } from "@/server/trades-query";

export const GET = handler((request: Request) => {
  const params = new URL(request.url).searchParams;
  const filters = readFilters(params);
  const { trades } = queryTrades(filters);
  const selectedIds = filters.accounts?.split(",").map((id) => id.trim());
  const selected = db
    .select()
    .from(accounts)
    .all()
    .filter((account) => !selectedIds || selectedIds.includes(account.id));
  const projection = currencyProjection(trades, selected, getCurrencyConversion());
  const cost = Number(params.get("scenarioCost") ?? "0");
  if (!Number.isFinite(cost) || cost < 0) throw new RequestError("Enter a nonnegative cost.");
  const mistakes = [
    ...new Set(trades.flatMap((trade) => trade.annotations?.mistakes ?? [])),
  ].sort();
  const tags = [...new Set(trades.flatMap((trade) => trade.annotations?.tags ?? []))].sort();
  return ok({
    currencyScope: projection.scope,
    mistakes,
    tags,
    result: projection.scope.monetary
      ? compareTradeScenario(projection.trades, {
          excludedMistakes: params.getAll("scenarioMistake"),
          excludedTags: params.getAll("scenarioTag"),
          extraCostPerTrade: cost,
          initialBalance: Math.max(0, projection.initialBalance),
        })
      : null,
  });
});
