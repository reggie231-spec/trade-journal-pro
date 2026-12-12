import type { AnnotatedTrade } from "./types";
import { clockTime, summarizeGroup } from "./analysis";
import { WEEKDAYS, weekdayOf, type Weekday } from "./time";

export interface TradingWindow {
  id: string;
  label: string;
  timeZone: string;
  /** Local HH:mm, inclusive. */
  start: string;
  /** Local HH:mm, exclusive. Earlier than start means overnight. */
  end: string;
  /** Optional local weekdays on which the window starts. */
  weekdays?: readonly Weekday[];
}

/** Conventional forex research presets, not exchange hours or holiday calendars. */
export const DEFAULT_TRADING_WINDOWS: readonly TradingWindow[] = [
  {
    id: "tokyo",
    label: "Asian (Tokyo)",
    timeZone: "Asia/Tokyo",
    start: "09:00",
    end: "18:00",
    weekdays: ["Mon", "Tue", "Wed", "Thu", "Fri"],
  },
  {
    id: "london",
    label: "London",
    timeZone: "Europe/London",
    start: "08:00",
    end: "17:00",
    weekdays: ["Mon", "Tue", "Wed", "Thu", "Fri"],
  },
  {
    id: "new-york",
    label: "New York",
    timeZone: "America/New_York",
    start: "08:00",
    end: "17:00",
    weekdays: ["Mon", "Tue", "Wed", "Thu", "Fri"],
  },
];

const validClock = (value: string): boolean => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

export function validateTradingWindow(window: TradingWindow): void {
  if (!window.id.trim() || !window.label.trim())
    throw new RangeError("Trading windows require an id and label");
  if (!validClock(window.start) || !validClock(window.end) || window.start === window.end)
    throw new RangeError("Trading windows require distinct HH:mm start and end times");
  if (window.weekdays?.some((day) => !WEEKDAYS.includes(day)))
    throw new RangeError("Invalid trading window weekday");
  if (!window.timeZone.trim()) throw new RangeError("Trading window requires a time zone");
  // Intl validates the IANA timezone, including daylight-saving rules.
  new Intl.DateTimeFormat("en", { timeZone: window.timeZone });
}

const validInstant = (iso: string): boolean =>
  /(?:Z|[+-]\d{2}:\d{2})$/i.test(iso) && Number.isFinite(Date.parse(iso));

function matchesValidatedWindow(iso: string, window: TradingWindow): boolean {
  if (!validInstant(iso)) return false;
  const local = clockTime(iso, window.timeZone);
  const overnight = window.start > window.end;
  const inWindow = overnight
    ? local >= window.start || local < window.end
    : local >= window.start && local < window.end;
  if (!inWindow) return false;
  if (!window.weekdays) return true;

  let day = WEEKDAYS.indexOf(weekdayOf(iso, window.timeZone));
  // A Friday overnight window may extend into Saturday morning.
  if (overnight && local < window.end) day = (day + 6) % 7;
  return window.weekdays.includes(WEEKDAYS[day]!);
}

function validateWindows(windows: readonly TradingWindow[]): void {
  const ids = new Set<string>();
  for (const window of windows) {
    validateTradingWindow(window);
    if (ids.has(window.id)) throw new RangeError("Duplicate trading window id");
    ids.add(window.id);
  }
}

/** An instant may match multiple overlapping windows. */
export function matchingTradingWindows(
  iso: string,
  windows: readonly TradingWindow[] = DEFAULT_TRADING_WINDOWS,
): string[] {
  validateWindows(windows);
  return windows.filter((window) => matchesValidatedWindow(iso, window)).map((window) => window.id);
}

export interface TradingWindowStats {
  id: string;
  label: string;
  closedTrades: number;
  wins: number;
  netPnl: number;
  winRate: number | null;
  expectancy: number | null;
  profitFactor: number | null;
  profitFactorIsInfinite: boolean;
  excludedInvalidTrades: number;
}

/**
 * Group completed trades by opening or closing instant. Overlapping windows
 * intentionally count a trade more than once across rows. Invalid P&L records
 * are excluded and counted per matching window; invalid timestamps cannot be
 * classified. Monetary metrics require a common account currency.
 */
export function summarizeTradingWindows(
  trades: AnnotatedTrade[],
  windows: readonly TradingWindow[] = DEFAULT_TRADING_WINDOWS,
  timestamp: "entry" | "exit" = "entry",
): TradingWindowStats[] {
  validateWindows(windows);
  const closed = trades.filter((trade) => trade.status !== "open");
  return windows.map((window) => {
    const matching = closed.filter((trade) => {
      const instant = timestamp === "entry" ? trade.openedAt : trade.closedAt;
      return instant !== undefined && matchesValidatedWindow(instant, window);
    });
    const valid = matching.filter((trade) => Number.isFinite(trade.netPnl));
    const group = summarizeGroup(valid);
    return {
      id: window.id,
      label: window.label,
      closedTrades: group.trades,
      wins: valid.filter((trade) => trade.status === "win").length,
      netPnl: group.netPnl,
      winRate: group.winRate,
      expectancy: group.trades > 0 ? group.netPnl / group.trades : null,
      profitFactor: group.profitFactor,
      profitFactorIsInfinite: group.noLosses,
      excludedInvalidTrades: matching.length - valid.length,
    };
  });
}
