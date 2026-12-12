import { and, eq } from "drizzle-orm";
import {
  buildRoundTrips,
  peakFixedStopRisk,
  type AnnotatedTrade,
  type ProfitCalcMethod,
} from "@luxalgo/journal-core";
import { accounts, db, executions } from "@/db";
import { executionInputsOf } from "./execution-inputs";
import { getMultipliers } from "./settings";

/**
 * Reconstruct the entire symbol history so a reversal fill is allocated to the
 * correct cycle, rather than treating the selected trade's fill IDs as isolated.
 * No schema migration or modification of historical trade annotations is needed.
 */
export function tradeExposure(trade: AnnotatedTrade) {
  const unavailable = { peakOpenQuantity: null, peakFixedStopRisk: null };
  const account = db.select().from(accounts).where(eq(accounts.id, trade.accountId)).get();
  if (!account) return unavailable;
  const rows = db
    .select()
    .from(executions)
    .where(and(eq(executions.accountId, trade.accountId), eq(executions.symbol, trade.symbol)))
    .all();
  const rebuilt = buildRoundTrips(executionInputsOf(rows), {
    method: account.profitCalcMethod as ProfitCalcMethod,
    multipliers: getMultipliers(),
  }).find((item) => item.key === trade.key);
  if (
    !rebuilt ||
    rebuilt.executionIds.length !== trade.executionIds.length ||
    rebuilt.executionIds.some((id, index) => id !== trade.executionIds[index])
  )
    return unavailable;
  return {
    peakOpenQuantity: rebuilt.peakOpenQuantity ?? null,
    peakFixedStopRisk: peakFixedStopRisk({ ...rebuilt, annotations: trade.annotations }),
  };
}
