"use client";

import { useEffect, useState } from "react";
import type {
  TradingWindow,
  TradingWindowStats,
  WinRateInterval,
} from "@luxalgo/journal-core";
import type { CurrencyScope } from "@/lib/currencies";
import { SESSION_ZONES } from "@/lib/session-zones";
import { useApi } from "@/lib/use-api";
import { fmtMoney, fmtNumber, fmtPercent, pnlClass } from "@/lib/utils";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { MonetaryValue } from "./privacy";
import { Skeleton } from "./ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

interface SessionData {
  currencyScope: CurrencyScope;
  timestamp: "entry" | "exit";
  windows: TradingWindow[];
  rows: (TradingWindowStats & { winRate95: WinRateInterval | null })[];
}

export function SessionReport({ query }: { query: string }) {
  const [timestamp, setTimestamp] = useState<"entry" | "exit">("entry");
  const [start, setStart] = useState("08:00");
  const [end, setEnd] = useState("08:30");
  const [zone, setZone] = useState<string>("Africa/Lagos");
  const [custom, setCustom] = useState<{ start: string; end: string; zone: string } | null>(null);
  useEffect(() => {
    try {
      const saved = localStorage.getItem("journal-key-time-v1");
      if (!saved) return;
      const value = JSON.parse(saved) as { start?: unknown; end?: unknown; zone?: unknown };
      if (
        typeof value.start !== "string" ||
        typeof value.end !== "string" ||
        typeof value.zone !== "string" ||
        !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.start) ||
        !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.end) ||
        value.start === value.end ||
        !SESSION_ZONES.some((choice) => choice.id === value.zone)
      )
        return;
      setStart(value.start);
      setEnd(value.end);
      setZone(value.zone);
      setCustom({ start: value.start, end: value.end, zone: value.zone });
    } catch {
      // A blocked or malformed browser preference must not stop the report.
    }
  }, []);
  const applyCustom = (value: { start: string; end: string; zone: string } | null) => {
    setCustom(value);
    try {
      if (value) localStorage.setItem("journal-key-time-v1", JSON.stringify(value));
      else localStorage.removeItem("journal-key-time-v1");
    } catch {
      // The current report remains usable without browser storage.
    }
  };
  const params = new URLSearchParams(query);
  params.set("sessionTimestamp", timestamp);
  if (custom) {
    params.set("sessionStart", custom.start);
    params.set("sessionEnd", custom.end);
    params.set("sessionZone", custom.zone);
  }
  const { data, loading, error } = useApi<SessionData>(`/api/sessions?${params.toString()}`);
  const currency = data?.currencyScope.currency ?? "USD";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sessions &amp; key times</CardTitle>
        <p className="text-sm text-muted-foreground">
          Compare completed trades using local-time windows. London and New York adjust for
          daylight saving; Tokyo and Nigeria retain their local clock conventions.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={timestamp === "entry" ? "default" : "outline"}
            aria-pressed={timestamp === "entry"}
            onClick={() => setTimestamp("entry")}
          >
            Entry time
          </Button>
          <Button
            size="sm"
            variant={timestamp === "exit" ? "default" : "outline"}
            aria-pressed={timestamp === "exit"}
            onClick={() => setTimestamp("exit")}
          >
            Exit time
          </Button>
        </div>
        <form
          className="flex flex-wrap items-end gap-3 rounded-lg border p-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (start && end && start !== end) applyCustom({ start, end, zone });
          }}
        >
          <label className="grid gap-1 text-xs font-medium">
            Timezone
            <select
              className="h-9 rounded-md border bg-background px-2 text-sm"
              value={zone}
              onChange={(event) => setZone(event.target.value)}
            >
              {SESSION_ZONES.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-medium">
            Start (inclusive)
            <input
              className="h-9 rounded-md border bg-background px-2 text-sm"
              type="time"
              required
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </label>
          <label className="grid gap-1 text-xs font-medium">
            End (exclusive)
            <input
              className="h-9 rounded-md border bg-background px-2 text-sm"
              type="time"
              required
              value={end}
              onChange={(event) => setEnd(event.target.value)}
            />
          </label>
          <Button type="submit" size="sm" disabled={!start || !end || start === end}>
            Analyze key time
          </Button>
          {custom && (
            <Button type="button" size="sm" variant="outline" onClick={() => applyCustom(null)}>
              Clear key time
            </Button>
          )}
          <p className="basis-full text-xs text-muted-foreground">
            Custom windows include all weekdays and weekends. An end earlier than start spans
            midnight. Your last applied custom window is saved in this browser.
          </p>
        </form>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : loading || !data ? (
          <Skeleton className="h-40" />
        ) : !data.currencyScope.monetary ? (
          <p className="rounded-lg border p-3 text-sm">
            Select accounts with a common currency or configure currency conversion in Settings.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Window (local time)</TableHead>
                  <TableHead className="text-right">Closed trades</TableHead>
                  <TableHead className="text-right">Win rate</TableHead>
                  <TableHead className="text-right">95% win-rate interval</TableHead>
                  <TableHead className="text-right">Net P&amp;L</TableHead>
                  <TableHead className="text-right">Expectancy / trade</TableHead>
                  <TableHead className="text-right">Profit factor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.rows.map((row) => {
                  const window = data.windows.find((item) => item.id === row.id);
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">
                        {row.label}
                        {window && (
                          <p className="whitespace-nowrap text-xs text-muted-foreground">
                            {window.start}–{window.end} · {window.timeZone}
                          </p>
                        )}
                        {row.excludedInvalidTrades > 0 && (
                          <p className="text-xs text-muted-foreground">
                            {row.excludedInvalidTrades} invalid records excluded
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{row.closedTrades}</TableCell>
                      <TableCell className="text-right">{fmtPercent(row.winRate)}</TableCell>
                      <TableCell className="whitespace-nowrap text-right">
                        {row.winRate95
                          ? `${fmtPercent(row.winRate95.lower)}–${fmtPercent(row.winRate95.upper)}`
                          : "–"}
                      </TableCell>
                      <TableCell className={`whitespace-nowrap text-right ${pnlClass(row.netPnl)}`}>
                        <MonetaryValue>{fmtMoney(row.netPnl, currency)}</MonetaryValue>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right">
                        {row.expectancy === null ? (
                          "–"
                        ) : (
                          <MonetaryValue>{fmtMoney(row.expectancy, currency)}</MonetaryValue>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {row.profitFactorIsInfinite
                          ? "∞"
                          : row.profitFactor === null
                            ? "–"
                            : fmtNumber(row.profitFactor)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">
          Presets are research conventions, not exchange calendars or verified optimal entry
          times. Sessions overlap, so rows are not additive. Win-rate intervals use the Wilson
          method under independent, stable trials; they do not establish profitability.
        </p>
      </CardContent>
    </Card>
  );
}
