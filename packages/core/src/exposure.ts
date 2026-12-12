import type { AnnotatedTrade } from "./types";

/**
 * Maximum remaining cost-basis loss at the annotated fixed stop, excluding fees.
 * This is not historical stop-loss risk or mark-to-market drawdown: stop changes
 * and market prices between executions are not available from round trips.
 * Null means exposure history, stop, multiplier or numeric inputs are unavailable.
 */
export const peakFixedStopRisk = (trade: AnnotatedTrade): number | null => {
  const stop = trade.annotations?.stopLoss;
  const multiplier =
    trade.contractMultiplier ??
    (["futures", "option", "cfd", "forex"].includes(trade.assetClass ?? "") ? null : 1);
  const points = trade.positionExposure;
  if (
    stop == null ||
    !Number.isFinite(stop) ||
    multiplier == null ||
    !Number.isFinite(multiplier) ||
    multiplier <= 0 ||
    !points?.length
  )
    return null;

  const sign = trade.direction === "long" ? 1 : -1;
  let peak = 0;
  for (const point of points) {
    if (
      !Number.isFinite(point.openQuantity) ||
      point.openQuantity <= 0 ||
      !Number.isFinite(point.openEntryNotional)
    )
      return null;
    const risk = (point.openEntryNotional - stop * point.openQuantity) * sign * multiplier;
    if (!Number.isFinite(risk)) return null;
    peak = Math.max(peak, risk);
  }
  return peak;
};
