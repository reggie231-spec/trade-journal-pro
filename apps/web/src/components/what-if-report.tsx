"use client";

import { useState } from "react";
import type { ScenarioMetrics } from "@luxalgo/journal-core";
import type { CurrencyScope } from "@/lib/currencies";
import { useApi } from "@/lib/use-api";
import { fmtMoney, fmtNumber, fmtPercent } from "@/lib/utils";
import { MonetaryValue } from "./privacy";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Skeleton } from "./ui/skeleton";

interface ScenarioData {
  currencyScope: CurrencyScope;
  mistakes: string[];
  tags: string[];
  result: {
    baseline: ScenarioMetrics;
    scenario: ScenarioMetrics;
    excludedTrades: number;
    invalidTrades: number;
  } | null;
}

export function WhatIfReport({ query }: { query: string }) {
  const [mistake, setMistake] = useState("");
  const [tag, setTag] = useState("");
  const [cost, setCost] = useState("0");
  const [applied, setApplied] = useState({ mistake: "", tag: "", cost: "0" });
  const params = new URLSearchParams(query);
  params.set("scenarioCost", applied.cost);
  if (applied.mistake) params.append("scenarioMistake", applied.mistake);
  if (applied.tag) params.append("scenarioTag", applied.tag);
  const { data, error, loading } = useApi<ScenarioData>(`/api/scenario?${params}`);
  const currency = data?.currencyScope.currency ?? "USD";

  return (
    <Card>
      <CardHeader>
        <CardTitle>What-if review</CardTitle>
        <p className="text-sm text-muted-foreground">
          Compare recorded results with a hypothetical exclusion of annotated trades and extra
          costs. This is a retrospective calculation, not a backtest or proof of causation.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            setApplied({ mistake, tag, cost });
          }}
        >
          <label className="grid gap-1 text-xs">
            Exclude mistake
            <select
              className="h-9 rounded border bg-background px-2 text-sm"
              value={mistake}
              onChange={(event) => setMistake(event.target.value)}
            >
              <option value="">None</option>
              {data?.mistakes.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs">
            Exclude tag
            <select
              className="h-9 rounded border bg-background px-2 text-sm"
              value={tag}
              onChange={(event) => setTag(event.target.value)}
            >
              <option value="">None</option>
              {data?.tags.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs">
            Extra cost per trade ({currency})
            <input
              type="number"
              min="0"
              step="any"
              required
              className="h-9 w-32 rounded border bg-background px-2 text-sm"
              value={cost}
              onChange={(event) => setCost(event.target.value)}
            />
          </label>
          <Button type="submit" size="sm" disabled={!cost || Number(cost) < 0}>
            Compare
          </Button>
        </form>
        {error ? (
          <p role="alert" className="text-sm text-destructive">{error}</p>
        ) : loading || !data ? (
          <Skeleton className="h-40" />
        ) : !data.result ? (
          <p className="text-sm">Select a common currency or configure conversion in Settings.</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              {([
                ["Recorded baseline", data.result.baseline],
                ["Hypothetical scenario", data.result.scenario],
              ] as const).map(([label, row]) => (
                <div key={label} className="space-y-2 rounded-lg border p-3 text-sm">
                  <h3 className="font-medium">{label}</h3>
                  <p>{row.trades} completed trades</p>
                  <p>Net P&amp;L: <MonetaryValue>{fmtMoney(row.netPnl, currency)}</MonetaryValue></p>
                  <p>Positive P&amp;L rate: {fmtPercent(row.positiveRate)}</p>
                  <p>Expectancy: {row.expectancy === null ? "–" : <MonetaryValue>{fmtMoney(row.expectancy, currency)}</MonetaryValue>}</p>
                  <p>Profit factor: {row.profitFactorIsInfinite ? "∞" : row.profitFactor === null ? "–" : fmtNumber(row.profitFactor)}</p>
                  <p>Realized drawdown: <MonetaryValue>{fmtMoney(row.maxDrawdown, currency)}</MonetaryValue></p>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {data.result.excludedTrades} trades excluded · {data.result.invalidTrades} invalid
              records omitted. Excluding losing trades after the fact can introduce hindsight
              bias. Positive P&amp;L rate may differ from the configured breakeven classification.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
