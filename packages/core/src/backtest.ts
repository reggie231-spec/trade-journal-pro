export interface ResearchCandle {
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
}

export type ResearchRule = "breakout" | "range-reentry";

export interface BacktestOptions {
  rule: ResearchRule;
  lookback: number;
  direction: "both" | "long" | "short";
  quantity: number;
  costPerFill: number;
}

export interface SimulatedTrade {
  direction: "long" | "short";
  entryAt: string;
  exitAt: string;
  entry: number;
  exit: number;
  netPnl: number;
  exitReason: "opposite-signal" | "end-of-data";
}

const MAX_CANDLES = 20_000;

function validCandle(candle: ResearchCandle): boolean {
  return (
    /(?:Z|[+-]\d{2}:\d{2})$/i.test(candle.timestamp) &&
    Number.isFinite(Date.parse(candle.timestamp)) &&
    [candle.open, candle.high, candle.low, candle.close].every(Number.isFinite) &&
    candle.high >= Math.max(candle.open, candle.close, candle.low) &&
    candle.low <= Math.min(candle.open, candle.close)
  );
}

/** A deliberately strict, unquoted OHLC CSV format. No implicit local timestamps. */
export function parseResearchCsv(csv: string): ResearchCandle[] {
  if (csv.length > 4_000_000) throw new RangeError("CSV exceeds 4 MB");
  const lines = csv.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  if (lines.shift()?.trim().toLowerCase() !== "timestamp,open,high,low,close")
    throw new RangeError("Expected header timestamp,open,high,low,close");
  if (!lines.length || lines.length > MAX_CANDLES)
    throw new RangeError("Provide 1–20,000 candle rows");
  const candles = lines.map((line, i) => {
    const fields = line.split(",").map((value) => value.trim());
    if (fields.length !== 5 || fields.some((value) => !value))
      throw new RangeError(`Invalid candle on CSV line ${i + 2}`);
    const candle = {
      timestamp: fields[0]!,
      open: Number(fields[1]),
      high: Number(fields[2]),
      low: Number(fields[3]),
      close: Number(fields[4]),
    };
    if (!validCandle(candle)) throw new RangeError(`Invalid candle on CSV line ${i + 2}`);
    return candle;
  });
  validateCandles(candles);
  return candles;
}

function validateCandles(candles: readonly ResearchCandle[]): void {
  if (!candles.length || candles.length > MAX_CANDLES)
    throw new RangeError("Provide 1–20,000 candles");
  let previous = -Infinity;
  for (const candle of candles) {
    if (!validCandle(candle)) throw new RangeError("Invalid OHLC candle");
    const time = Date.parse(candle.timestamp);
    if (time <= previous) throw new RangeError("Candles must be strictly chronological");
    previous = time;
  }
}

/**
 * Single-instrument, one-position research model. A signal from a completed
 * candle is executed at the NEXT candle open. No intrabar execution assumptions.
 * Positions reverse or flatten on opposite signals and liquidate at dataset end.
 * All prices are in one currency per unit; costs are fixed per fill.
 */
export function runResearchBacktest(candles: readonly ResearchCandle[], options: BacktestOptions) {
  validateCandles(candles);
  const { lookback, quantity, costPerFill, rule, direction } = options;
  if (
    !Number.isInteger(lookback) ||
    lookback < 1 ||
    lookback > 500 ||
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    !Number.isFinite(costPerFill) ||
    costPerFill < 0 ||
    !["breakout", "range-reentry"].includes(rule) ||
    !["both", "long", "short"].includes(direction)
  )
    throw new RangeError("Invalid backtest settings");

  type Side = SimulatedTrade["direction"];
  const state: { position: { direction: Side; entryAt: string; entry: number } | null } = {
    position: null,
  };
  const trades: SimulatedTrade[] = [];
  let netPnl = 0;
  let peak = 0;
  let maxRealizedDrawdown = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let wins = 0;

  const closePosition = (candle: ResearchCandle, price: number, exitReason: SimulatedTrade["exitReason"]) => {
    if (!state.position) return;
    const pnl =
      (price - state.position.entry) * (state.position.direction === "long" ? 1 : -1) * quantity -
      2 * costPerFill;
    if (!Number.isFinite(pnl) || !Number.isFinite(netPnl + pnl))
      throw new RangeError("Backtest exceeds supported numeric range");
    trades.push({ ...state.position, exitAt: candle.timestamp, exit: price, netPnl: pnl, exitReason });
    netPnl += pnl;
    if (pnl > 0) {
      wins++;
      grossProfit += pnl;
    } else grossLoss -= pnl;
    peak = Math.max(peak, netPnl);
    maxRealizedDrawdown = Math.max(maxRealizedDrawdown, peak - netPnl);
    state.position = null;
  };

  for (let i = lookback; i + 1 < candles.length; i++) {
    const current = candles[i]!;
    let high = -Infinity;
    let low = Infinity;
    for (let j = i - lookback; j < i; j++) {
      high = Math.max(high, candles[j]!.high);
      low = Math.min(low, candles[j]!.low);
    }

    let signal: Side | null = null;
    if (rule === "breakout") {
      if (current.close > high) signal = "long";
      else if (current.close < low) signal = "short";
    } else {
      const inside = current.close > low && current.close < high;
      const sweptLow = current.low < low;
      const sweptHigh = current.high > high;
      // Both sides swept: direction is ambiguous at candle resolution.
      if (inside && sweptLow && !sweptHigh) signal = "long";
      else if (inside && sweptHigh && !sweptLow) signal = "short";
    }
    if (!signal || state.position?.direction === signal) continue;

    const next = candles[i + 1]!;
    if (state.position) closePosition(next, next.open, "opposite-signal");
    if (direction === "both" || direction === signal)
      state.position = { direction: signal, entryAt: next.timestamp, entry: next.open };
  }

  const last = candles[candles.length - 1]!;
  if (state.position) closePosition(last, last.close, "end-of-data");
  if (![grossProfit, grossLoss, maxRealizedDrawdown].every(Number.isFinite))
    throw new RangeError("Backtest summary exceeds supported numeric range");
  return {
    trades,
    netPnl,
    closedTrades: trades.length,
    winRate: trades.length ? wins / trades.length : null,
    expectancy: trades.length ? netPnl / trades.length : null,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : null,
    profitFactorIsInfinite: grossProfit > 0 && grossLoss === 0,
    maxRealizedDrawdown,
  };
}
