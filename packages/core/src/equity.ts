import type { RoundTrip } from "./types";
import { dayKeyOf } from "./time";
import { CompensatedSum } from "./numeric";

export interface EquityPoint {
  /** ISO timestamp (trade close) or day key, depending on the curve. */
  t: string;
  cumNetPnl: number;
}

export interface DayStats {
  date: string;
  netPnl: number;
  grossPnl: number;
  fees: number;
  trades: number;
  wins: number;
  losses: number;
  breakevens: number;
  volume: number;
}

const closedByCloseTime = (trades: RoundTrip[]): RoundTrip[] =>
  trades
    .filter((t): t is RoundTrip & { closedAt: string } => t.status !== "open" && !!t.closedAt)
    .sort(
      (a, b) => Date.parse(a.closedAt!) - Date.parse(b.closedAt!) || a.key.localeCompare(b.key),
    );

/** Trade-level equity curve: cumulative net P&L at each trade close. */
export const equityCurve = (trades: RoundTrip[]): EquityPoint[] => {
  const cum = new CompensatedSum();
  return closedByCloseTime(trades).map((trade) => ({
    t: trade.closedAt!,
    cumNetPnl: cum.add(trade.netPnl),
  }));
};

/** Per-day realized stats, keyed "YYYY-MM-DD" in the given timezone. */
export const dailyStats = (trades: RoundTrip[], timeZone = "UTC"): DayStats[] => {
  const days = new Map<string, DayStats>();
  const sums = new Map<string, { net: CompensatedSum; gross: CompensatedSum; fees: CompensatedSum; volume: CompensatedSum }>();
  for (const trade of closedByCloseTime(trades)) {
    const date = dayKeyOf(trade.closedAt!, timeZone);
    let day = days.get(date);
    if (!day) {
      day = {
        date,
        netPnl: 0,
        grossPnl: 0,
        fees: 0,
        trades: 0,
        wins: 0,
        losses: 0,
        breakevens: 0,
        volume: 0,
      };
      days.set(date, day);
      sums.set(date, {
        net: new CompensatedSum(),
        gross: new CompensatedSum(),
        fees: new CompensatedSum(),
        volume: new CompensatedSum(),
      });
    }
    const sum = sums.get(date)!;
    day.netPnl = sum.net.add(trade.netPnl);
    day.grossPnl = sum.gross.add(trade.grossPnl);
    day.fees = sum.fees.add(trade.fees);
    day.trades += 1;
    day.volume = sum.volume.add(trade.quantity);
    if (trade.status === "win") day.wins += 1;
    else if (trade.status === "loss") day.losses += 1;
    else day.breakevens += 1;
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
};

/** Daily cumulative net P&L curve (one point per trading day). */
export const dailyCumulative = (trades: RoundTrip[], timeZone = "UTC"): EquityPoint[] => {
  return dailyCumulativeFromDays(dailyStats(trades, timeZone));
};

/** Daily totals are already ordered by date. */
export const dailyCumulativeFromDays = (days: DayStats[]): EquityPoint[] => {
  const cum = new CompensatedSum();
  return days.map((day) => ({ t: day.date, cumNetPnl: cum.add(day.netPnl) }));
};

export interface DrawdownStats {
  /** Deepest peak-to-trough fall of the curve, as a positive number. */
  maxDrawdown: number;
  /** Largest relative fall. Null when no observed point has a positive equity peak. */
  maxDrawdownPct: number | null;
  peak: number;
}

export interface RelativeDrawdownPoint {
  t: string;
  /** Fall from the running equity peak as a positive fraction. */
  drawdownPct: number | null;
}

/** Point-in-time relative drawdown for an underwater chart. */
export const relativeDrawdownCurve = (
  curve: EquityPoint[],
  initialBalance = 0,
): RelativeDrawdownPoint[] => {
  let peak = 0;
  return curve.map((point) => {
    if (point.cumNetPnl > peak) peak = point.cumNetPnl;
    const base = initialBalance + peak;
    return {
      t: point.t,
      drawdownPct: base > 0 ? (peak - point.cumNetPnl) / base : null,
    };
  });
};

/** Drawdown over any cumulative curve. `initialBalance` anchors the percentage. */
export const drawdown = (curve: EquityPoint[], initialBalance = 0): DrawdownStats => {
  let peak = 0;
  let maxDrawdown = 0;
  let maxDrawdownPct: number | null = null;
  for (const point of curve) {
    if (point.cumNetPnl > peak) peak = point.cumNetPnl;
    const dd = peak - point.cumNetPnl;
    if (dd > maxDrawdown) maxDrawdown = dd;

    // Monetary and percentage drawdowns can peak at different points.
    const base = initialBalance + peak;
    if (base > 0) {
      const pct = dd / base;
      if (maxDrawdownPct === null || pct > maxDrawdownPct) maxDrawdownPct = pct;
    }
  }
  return { maxDrawdown, maxDrawdownPct, peak };
};

export interface IntradayPoint {
  t: string;
  cumNetPnl: number;
}

/**
 * Running realized P&L across one day, built from per-exit attributions.
 * Fees are spread across a trade's exits pro-rata by exit quantity, so the
 * curve ends exactly at the day's net P&L.
 */
export const intradayCurve = (
  trades: RoundTrip[],
  executionTimes: Map<string, string>,
  date: string,
  timeZone = "UTC",
): IntradayPoint[] => {
  const events: { t: string; pnl: number }[] = [];
  for (const trade of trades) {
    const totalExitQty = trade.exits.reduce((total, exit) => total + exit.quantity, 0);
    for (const exit of trade.exits) {
      const t = executionTimes.get(exit.executionId);
      if (!t || dayKeyOf(t, timeZone) !== date) continue;
      const feeShare = totalExitQty > 0 ? trade.fees * (exit.quantity / totalExitQty) : 0;
      events.push({ t, pnl: exit.grossPnl - feeShare });
    }
  }
  events.sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
  const cum = new CompensatedSum();
  return events.map((event) => ({ t: event.t, cumNetPnl: cum.add(event.pnl) }));
};
