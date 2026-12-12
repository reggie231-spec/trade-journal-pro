"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { RefreshCw, AlertCircle, CheckCircle2 } from "lucide-react";
import { useApi } from "@/lib/use-api";
import { BrokerLogo } from "./broker-logo";

interface SyncStatus {
  id: string;
  name: string;
  server: string;
  brokerName: string;
  login: string;
  disconnected: boolean;
  verified: boolean;
  verifiedAt?: string | null;
  lastSyncAt: string | null;
  auto: boolean;
  syncing: boolean;
  error: string | null;
}

export function Mt5DashboardStatus({ accountIds, onSynced }: { accountIds: string | null; onSynced: () => void }) {
  const { data, refresh, error } = useApi<{ accounts: SyncStatus[] }>("/api/mt5/status");
  const previous = useRef<string | null>(null);
  const selected = accountIds?.split(",").map(id => id.trim());
  const rows = (data?.accounts ?? []).filter(row => !selected || selected.includes(row.id));
  const initial = rows.some(row => row.auto && (!row.verified || !row.lastSyncAt));
  const auto = rows.some(row => row.auto || row.syncing);
  const version = rows.map(row => row.id + ":" + (row.lastSyncAt ?? "")).sort().join("|");
  useEffect(() => {
    if (!data) return;
    if (previous.current !== version) {
      // Also refresh on the first successful status read; sync may have completed
      // between the dashboard's original stats request and this status response.
      if (rows.some(row => row.lastSyncAt)) onSynced();
      previous.current = version;
    }
  }, [data, version, onSynced, rows]);
  useEffect(() => {
    if (!auto && !error) return;
    const timer = window.setInterval(refresh, initial ? 3000 : 15000);
    return () => window.clearInterval(timer);
  }, [auto, initial, error, refresh]);
  if (!rows.length) return null;
  return <div className="mx-4 mt-3 space-y-2">
    {rows.map(row => (
      <div key={row.id} role="status" className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
        {row.syncing || (!row.lastSyncAt && row.auto && !row.error) ? <RefreshCw className="h-4 w-4 animate-spin text-primary" /> : row.error ? <AlertCircle className="h-4 w-4 text-destructive" /> : <CheckCircle2 className="h-4 w-4 text-muted-foreground" />}
        <BrokerLogo server={row.server} broker={row.brokerName} />
        <div className="min-w-0 flex-1">
          <p className="font-medium">{row.brokerName} · {row.login} · {row.disconnected ? "Disconnected" : row.verified && row.syncing ? "Connected · Importing history…" : row.error ? "Sync needs attention" : !row.auto ? "Sync paused" : row.verified ? "Connected" : "Connecting to MT5…"}</p>
          <p className="text-xs text-muted-foreground">{row.disconnected ? "Saved trade history is available. Reconnect to resume updates." : row.error && !row.syncing ? row.error : row.verified && !row.lastSyncAt ? "Read-only broker login verified. Full history is being imported." : row.lastSyncAt ? "Last successful sync: " + new Date(row.lastSyncAt).toLocaleString() : "Waiting for broker verification. History will appear automatically."}</p>
        </div>
        <Link href="/import" className="text-xs font-medium text-primary underline-offset-2 hover:underline">Manage connection</Link>
      </div>
    ))}
  </div>;
}
