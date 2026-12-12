"use client";

import { useState } from "react";
import { parseResearchCsv, runResearchBacktest, type BacktestOptions } from "@luxalgo/journal-core";
import { fmtNumber, fmtPercent } from "@/lib/utils";
import { MonetaryValue } from "./privacy";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

export function BacktestReport() {
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [options, setOptions] = useState<BacktestOptions>({
    rule: "breakout",
    lookback: 20,
    direction: "both",
    quantity: 1,
    costPerFill: 0,
  });
  const [result, setResult] = useState<ReturnType<typeof runResearchBacktest> | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = () => {
    setResult(null);
    setError("");
    try {
      setResult(runResearchBacktest(parseResearchCsv(csv), options));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not run backtest.");
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Historical research (optional)</CardTitle>
        <p className="text-sm text-muted-foreground">
          Test generic candle rules on your own OHLC CSV. Runs in your browser and never
          creates journal trades. No strategy is required.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="grid gap-1 text-sm">
          Candle CSV (up to 20,000 rows)
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              setCsv("");
              setResult(null);
              setError("");
              setFileName("");
              if (!file) return;
              if (file.size > 4_000_000) {
                setError("CSV exceeds 4 MB.");
                return;
              }
              setBusy(true);
              try {
                setCsv(await file.text());
                setFileName(file.name);
              } catch {
                setError("Could not read the CSV.");
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
        <p className="text-xs text-muted-foreground">
          Header: timestamp,open,high,low,close. Use strictly chronological ISO timestamps
          with explicit offsets or Z. Prices and costs must share a currency per unit.
          {fileName && ` Loaded: ${fileName}.`}
        </p>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            run();
          }}
        >
          <label className="grid gap-1 text-xs">
            Research rule
            <select
              className="h-9 rounded border bg-background px-2 text-sm"
              value={options.rule}
              onChange={(event) => {
                setResult(null);
                setOptions({ ...options, rule: event.target.value as BacktestOptions["rule"] });
              }}
            >
              <option value="breakout">Prior-range breakout</option>
              <option value="range-reentry">Single-side sweep &amp; re-entry</option>
            </select>
          </label>
          <label className="grid gap-1 text-xs">
            Direction
            <select
              className="h-9 rounded border bg-background px-2 text-sm"
              value={options.direction}
              onChange={(event) => {
                setResult(null);
                setOptions({ ...options, direction: event.target.value as BacktestOptions["direction"] });
              }}
            >
              <option value="both">Both</option>
              <option value="long">Long only</option>
              <option value="short">Short only</option>
            </select>
          </label>
          {([
            ["lookback", "Lookback bars", 1, 500, "1"],
            ["quantity", "Quantity", 0.000001, undefined, "any"],
            ["costPerFill", "Cost per fill", 0, undefined, "any"],
          ] as const).map(([key, label, min, max, step]) => (
            <label key={key} className="grid gap-1 text-xs">
              {label}
              <input
                type="number"
                required
                min={min}
                max={max}
                step={step}
                className="h-9 w-28 rounded border bg-background px-2 text-sm"
                value={Number.isFinite(options[key]) ? options[key] : ""}
                onChange={(event) => {
                  setResult(null);
                  setOptions({ ...options, [key]: event.target.valueAsNumber });
                }}
              />
            </label>
          ))}
          <Button type="submit" size="sm" disabled={!csv || busy}>
            Run research
          </Button>
        </form>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {result && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <p>Trades: {result.closedTrades}</p>
              <p>Win rate: {fmtPercent(result.winRate)}</p>
              <p>Net P&amp;L: <MonetaryValue>{fmtNumber(result.netPnl)}</MonetaryValue></p>
              <p>Expectancy: {result.expectancy === null ? "–" : <MonetaryValue>{fmtNumber(result.expectancy)}</MonetaryValue>}</p>
              <p>Profit factor: {result.profitFactorIsInfinite ? "∞" : result.profitFactor === null ? "–" : fmtNumber(result.profitFactor)}</p>
              <p>Realized drawdown: <MonetaryValue>{fmtNumber(result.maxRealizedDrawdown)}</MonetaryValue></p>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Side</TableHead>
                    <TableHead>Entry timestamp</TableHead>
                    <TableHead>Exit timestamp</TableHead>
                    <TableHead>Entry</TableHead>
                    <TableHead>Exit</TableHead>
                    <TableHead>Net P&amp;L</TableHead>
                    <TableHead>Exit reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.trades.slice(0, 100).map((trade, index) => (
                    <TableRow key={index}>
                      <TableCell>{trade.direction}</TableCell>
                      <TableCell>{trade.entryAt}</TableCell>
                      <TableCell>{trade.exitAt}</TableCell>
                      <TableCell><MonetaryValue>{fmtNumber(trade.entry)}</MonetaryValue></TableCell>
                      <TableCell><MonetaryValue>{fmtNumber(trade.exit)}</MonetaryValue></TableCell>
                      <TableCell><MonetaryValue>{fmtNumber(trade.netPnl)}</MonetaryValue></TableCell>
                      <TableCell>{trade.exitReason}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="text-xs text-muted-foreground">Showing the first 100 simulated trades; totals include all trades.</p>
          </>
        )}
        <p className="text-xs text-muted-foreground">
          Signals use completed candles and execute at the next open. Opposite signals
          flatten or reverse the position; the last position is closed at the final close.
          No intrabar fills, leverage, financing, variable spreads, stop history, or multi-timeframe
          CRT/DOL detection are modeled. Sweep/re-entry is a generic research rule, not a full
          CRT strategy or validated edge.
        </p>
      </CardContent>
    </Card>
  );
}
