import { plannedR, tradeRisk } from "./analysis";
import type { AnnotatedTrade } from "./types";

export interface ReviewFlag {
  id: string;
  message: string;
}

/** Evidence-based review prompts, not automatic mistake labels or trade advice. */
export function reviewFlags(trade: AnnotatedTrade): ReviewFlag[] {
  const result: ReviewFlag[] = [];
  const stop = trade.annotations?.stopLoss;
  const target = trade.annotations?.profitTarget;
  const risk = tradeRisk(trade);
  if (stop == null) result.push({ id: "missing-stop", message: "No planned stop is recorded." });
  else if (risk === null)
    result.push({
      id: "unavailable-risk",
      message: "Planned risk cannot be calculated from the recorded stop, quantity and multiplier.",
    });
  if (target == null)
    result.push({ id: "missing-target", message: "No planned target is recorded." });
  else if (stop != null && plannedR(trade) === null)
    result.push({ id: "unavailable-plan", message: "Recorded stop and target do not produce a valid planned R." });
  if (trade.status !== "open" && risk !== null && Number.isFinite(trade.netPnl) && -trade.netPnl > risk)
    result.push({
      id: "loss-above-recorded-risk",
      message: "Realized net loss exceeds the recorded planned-risk amount. Review costs and execution; this alone does not establish a stop violation.",
    });
  if (trade.status !== "open" && !trade.annotations?.reviewed)
    result.push({ id: "unreviewed", message: "Completed trade has not been marked reviewed." });
  return result;
}
