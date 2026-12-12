"use client";

import { useState } from "react";
import { useApi, postJson } from "@/lib/use-api";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Input } from "./ui/input";

interface Connection { id: string; name: string; currency: string; lastSyncAt: string | null; enabled: boolean; archived: boolean; }

export function Mt5Connect() {
  const { data, refresh, error: loadError } = useApi<{ accounts: Connection[] }>("/api/mt5/connections");
  const [name, setName] = useState("MT5");
  const [currency, setCurrency] = useState("USD");
  const [issued, setIssued] = useState<{ id: string; token: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (body: unknown) => {
    setBusy(true); setError(""); setIssued(null);
    try {
      const result = await postJson<{ id: string; token?: string }>("/api/mt5/connections", body);
      if (result.token) setIssued({ id: result.id, token: result.token });
      refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not configure MT5."); }
    finally { setBusy(false); }
  };
  return (
    <Card>
      <CardHeader><CardTitle>MetaTrader 5 — read-only terminal sync</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">Sync deal history from MT5 running on your Windows PC or VPS. No broker password or trading permissions are sent to this website. Create a dedicated account per MT5 login; do not mix uploaded statements into it.</p>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void submit({ name, currency }); }}>
          <label className="grid gap-1 text-xs">Account name<Input value={name} required onChange={(event) => setName(event.target.value)} /></label>
          <label className="grid gap-1 text-xs">Exact broker account currency<Input value={currency} required onChange={(event) => setCurrency(event.target.value.toUpperCase())} /></label>
          <Button disabled={busy || !name.trim() || !/^[A-Z]{3,8}$/.test(currency)} type="submit">Create connection</Button>
        </form>
        {(error || loadError) && <p role="alert" className="text-sm text-destructive">{error || loadError}</p>}
        {data?.accounts?.filter((account) => !account.archived).map((account) => (
          <div key={account.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-sm">
            <div><p className="font-medium">{account.name} · {account.currency}</p><p className="text-xs text-muted-foreground">ID: {account.id} · {account.enabled ? "Enabled" : "Revoked"} · {account.lastSyncAt ? "Last sync " + account.lastSyncAt : "Not synced"}</p></div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void submit({ accountId: account.id, action: "rotate" })}>New token</Button>
              {account.enabled && <Button size="sm" variant="outline" disabled={busy} onClick={() => void submit({ accountId: account.id, action: "revoke" })}>Revoke</Button>}
            </div>
          </div>
        ))}
        {issued && <div className="space-y-2 rounded border p-3 text-sm">
          <p className="font-medium">Copy this token now. It is shown once.</p>
          <Input readOnly value={issued.token} onFocus={(event) => event.target.select()} />
          <p>Connection ID: {issued.id}</p>
          <pre className="overflow-x-auto whitespace-pre-wrap rounded bg-muted p-2 text-xs">{`py mt5_bridge.py --url ${window.location.origin} --account ${issued.id} --offset-minutes 0`}</pre>
          <p className="text-xs text-muted-foreground">Confirm the deal clock is UTC before using offset 0. If the broker clock is offset, specify the verified offset in minutes. A fixed offset is not suitable for history spanning broker DST changes; compare timestamps before using session analytics.</p>
          <Button variant="outline" size="sm" onClick={() => setIssued(null)}>Hide token</Button>
        </div>}
        <div className="space-y-2 text-sm">
          <p>Install Python 3 on Windows, open MT5 and log in to the account. Install the official package with <code>py -m pip install MetaTrader5</code>.</p>
          <a href="/mt5_bridge.py" download className="underline">Download MT5 bridge script</a>
          <p>Run the command above in the script folder. Enter the journal token when prompted. The script syncs every 60 seconds while running; use <code>--once</code> for a single sync.</p>
          <p className="text-xs text-muted-foreground">Trade deal profits, commissions and swaps are retained as reported. Non-trade cash transactions and separately booked fees are excluded; contract multipliers, account balance and live prices are not automatically synced. Non-FX symbols are classified as CFDs in this version. Compare totals against your broker statement.</p>
        </div>
      </CardContent>
    </Card>
  );
}
