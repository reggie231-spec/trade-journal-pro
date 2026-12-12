import type { TradeMetrics } from "./metrics";

export interface WinRateInterval {
  estimate: number;
  lower: number;
  upper: number;
}

export interface EdgeEvidence {
  closedTrades: number;
  /** Approximate 95% Wilson interval for the win probability under independent trials. */
  winRate95: WinRateInterval | null;
  /** Observed net P&L per closed trade, not a forecast or confidence bound. */
  observedExpectancy: number | null;
}

/**
 * Wilson score interval for the proportion of closed trades classified as wins.
 * Breakevens are included in the denominator. Correlated trades, strategy
 * changes, selection bias and market regimes can invalidate nominal coverage.
 * This is not a confidence interval for profitability or the composite Edge Score.
 */
export function winRateInterval(wins: number, closedTrades: number): WinRateInterval | null {
  if (
    !Number.isSafeInteger(wins) ||
    !Number.isSafeInteger(closedTrades) ||
    closedTrades <= 0 ||
    wins < 0 ||
    wins > closedTrades
  )
    return null;

  const rate = wins / closedTrades;
  const z = 1.959963984540054;
  const z2 = z * z;
  const denominator = 1 + z2 / closedTrades;
  const center = (rate + z2 / (2 * closedTrades)) / denominator;
  const radius =
    (z * Math.sqrt((rate * (1 - rate) + z2 / (4 * closedTrades)) / closedTrades)) /
    denominator;
  return {
    estimate: rate,
    lower: wins === 0 ? 0 : Math.max(0, center - radius),
    upper: wins === closedTrades ? 1 : Math.min(1, center + radius),
  };
}

/** Evidence alongside the existing Edge Score, without altering its formula. */
export function computeEdgeEvidence(
  metrics: Pick<TradeMetrics, "wins" | "closedTrades" | "expectancy">,
): EdgeEvidence {
  const interval = winRateInterval(metrics.wins, metrics.closedTrades);
  const expectancy = metrics.expectancy;
  return {
    closedTrades: metrics.closedTrades,
    winRate95: interval,
    observedExpectancy:
      interval !== null && expectancy !== null && Number.isFinite(expectancy) ? expectancy : null,
  };
}
