import type { AnnotatedTrade } from "./types";
import { drawdown, equityCurve } from "./equity";
import { summarizeGroup } from "./analysis";

export interface ScenarioOptions {
  excludedMistakes?: readonly string[];
  excludedTags?: readonly string[];
  /** Additional execution cost per closed round trip, in a common currency. */
  extraCostPerTrade?: number;
  initialBalance?: number;
}

export interface ScenarioMetrics {
  trades: number;
  netPnl: number;
  expectancy: number | null;
  positiveRate: number | null;
  profitFactor: number | null;
  profitFactorIsInfinite: boolean;
  maxDrawdown: number;
  maxDrawdownPct: number | null;
}

function measure(trades: AnnotatedTrade[], initialBalance: number): ScenarioMetrics {
  const summary = summarizeGroup(trades);
  const dd = drawdown(equityCurve(trades), initialBalance);
  return {
    trades: summary.trades,
    netPnl: summary.netPnl,
    expectancy: summary.trades ? summary.netPnl / summary.trades : null,
    positiveRate: summary.trades
      ? trades.filter((trade) => trade.netPnl > 0).length / summary.trades
      : null,
    profitFactor: summary.profitFactor,
    profitFactorIsInfinite: summary.noLosses,
    maxDrawdown: dd.maxDrawdown,
    maxDrawdownPct: dd.maxDrawdownPct,
  };
}

/** Retrospective bookkeeping only: not a market simulation or causal estimate. */
export function compareTradeScenario(trades: AnnotatedTrade[], options: ScenarioOptions = {}) {
  const cost = options.extraCostPerTrade ?? 0;
  const balance = options.initialBalance ?? 0;
  if (!Number.isFinite(cost) || cost < 0 || !Number.isFinite(balance) || balance < 0)
    throw new RangeError("Scenario costs and starting balance must be finite and nonnegative");
  const closed = trades.filter((trade) => trade.status !== "open");
  const valid = closed.filter(
    (trade) =>
      Number.isFinite(trade.netPnl) &&
      !!trade.closedAt &&
      Number.isFinite(Date.parse(trade.closedAt)),
  );
  const mistakes = new Set(options.excludedMistakes);
  const tags = new Set(options.excludedTags);
  const kept = valid.filter(
    (trade) =>
      !trade.annotations?.mistakes?.some((mistake) => mistakes.has(mistake)) &&
      !trade.annotations?.tags?.some((tag) => tags.has(tag)),
  );
  const adjusted: AnnotatedTrade[] = kept.map((trade) => {
    const netPnl = trade.netPnl - cost;
    const fees = trade.fees + cost;
    if (!Number.isFinite(netPnl) || !Number.isFinite(fees))
      throw new RangeError("Scenario cost exceeds supported numeric range");
    return {
      ...trade,
      netPnl,
      fees,
      status: netPnl > 0 ? "win" : netPnl < 0 ? "loss" : "breakeven",
    };
  });
  return {
    baseline: measure(valid, balance),
    scenario: measure(adjusted, balance),
    excludedTrades: valid.length - kept.length,
    invalidTrades: closed.length - valid.length,
  };
}
