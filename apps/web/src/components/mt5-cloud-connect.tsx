"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useApi,postJson } from "@/lib/use-api";
import { Button } from "./ui/button";
import { Card,CardHeader,CardTitle,CardContent } from "./ui/card";
import { Input } from "./ui/input";
import { MonetaryValue } from "./privacy";

interface CloudAccount { id:string; name:string; login:string; server:string; currency:string; auto:boolean; lastSyncAt:string|null; error:string|null; snapshot:{balance:number;equity:number;dealCount:number;orderCount:number;cashCount:number;missingCommissionFields:number;missingSwapFields:number;positions:unknown[];pendingOrders:unknown[]}|null }
export function Mt5CloudConnect() {
  const router = useRouter();
  const {data,refresh,error:loadError}=useApi<{configured:boolean;accounts:CloudAccount[]}>("/api/mt5/cloud");
  const [login,setLogin]=useState("");
  const [server,setServer]=useState("");
  const [password,setPassword]=useState("");
  const [consent,setConsent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  useEffect(() => {
    if (!data?.accounts?.some(account => account.auto) || typeof refresh !== "function") return;
    const timer = window.setInterval(refresh, 15000);
    return () => window.clearInterval(timer);
  }, [data?.accounts, refresh]);
  const submit=async (body: { action: string; [key: string]: unknown }) => {
    setBusy(true);setMessage("");
    try {
      const result = await postJson<{ id?: string; pending?: boolean; message?: string }>("/api/mt5/cloud",body);
      if (body.action === "create") {
        if (!result.id) throw new Error("Connection could not be confirmed.");
        setPassword("");
        router.push("/?accounts=" + encodeURIComponent(result.id));
        return;
      }
      setMessage(result.message ?? "Updated. See connection status below.");
      refresh();
    }
    catch(e){setMessage(e instanceof Error?e.message:"Connection failed.");}
    finally{setBusy(false);}
  };
  const download=async(id:string)=>{
    try {
      const r=await postJson<{history:unknown}>("/api/mt5/cloud",{action:"export",id});
      if(!r.history){setMessage("No successful history sync yet.");return;}
      const url=URL.createObjectURL(new Blob([JSON.stringify(r.history,null,2)],{type:"application/json"}));
      const a=document.createElement("a");a.href=url;a.download="mt5-broker-history.json";a.click();URL.revokeObjectURL(url);
    }catch(e){setMessage(e instanceof Error?e.message:"Export failed.");}
  };
  return <Card><CardHeader><CardTitle>Connect MetaTrader 5</CardTitle></CardHeader><CardContent className="space-y-3">
    <p className="text-sm text-muted-foreground">Enter your MT5 details once. We will open your dashboard and import trades automatically. Uses MetaApi; provider charges may apply. Investor password only.</p>
    {data?.configured===false && <p className="text-sm">Cloud sync is not available yet. Contact the journal administrator or upload a statement instead.</p>}
    <form className="grid gap-2" onSubmit={e=>{e.preventDefault();if (!busy) void submit({action:"create",login:login.trim(),server:server.trim(),password,consent});}}>
      <label className="text-sm">MT5 login ID<Input required inputMode="numeric" value={login} onChange={e=>setLogin(e.target.value)}/></label>
      <label className="text-sm">Exact broker server<Input required value={server} onChange={e=>setServer(e.target.value)} placeholder="e.g. Exness-MT5Real..." /></label>
      <label className="text-sm">Investor password<Input required type="password" autoComplete="off" value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <label className="flex gap-2 text-xs"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>I authorize MetaApi to use these read-only credentials for ongoing automatic synchronization (every 5 minutes); provider charges may apply.</label>
      <Button type="submit" disabled={!data?.configured || busy || !consent || !login || !server || !password}>{busy ? "Connecting…" : "Connect MT5 & sync"}</Button>
    </form>
    {(message||loadError)&&<p role="status" className="text-sm">{message||loadError}</p>}
    {data?.accounts?.map(a=><div key={a.id} className="space-y-2 rounded border p-3 text-sm">
      <p className="font-medium">{a.name} · {a.server}</p><p>{a.lastSyncAt?"Last sync: "+a.lastSyncAt:a.auto?"Connecting / awaiting first successful sync":"Not synchronized yet"}</p>
      {a.error&&<p className="text-destructive">{a.error}</p>}
      {a.snapshot&&<div className="space-y-1"><p>Balance: <MonetaryValue>{a.currency+" "+a.snapshot.balance}</MonetaryValue> · Equity: <MonetaryValue>{a.currency+" "+a.snapshot.equity}</MonetaryValue></p><p>{a.snapshot.dealCount} deals · {a.snapshot.orderCount} historical orders · {a.snapshot.cashCount} non-trade records</p><p>{a.snapshot.positions.length} open positions · {a.snapshot.pendingOrders.length} pending orders</p>{(a.snapshot.missingCommissionFields>0||a.snapshot.missingSwapFields>0)&&<p className="text-amber-500">Provider omitted commission or swap fields on some deals; check the broker statement.</p>}</div>}
      <div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy} onClick={()=>void submit({action:"sync",id:a.id})}>Sync now</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>void submit({action:"auto",id:a.id,auto:!a.auto})}>{a.auto?"Pause sync":"Resume automatic sync"}</Button><Button size="sm" variant="outline" onClick={()=>void download(a.id)}>Export broker records</Button></div>
    </div>)}
    <p className="text-xs text-muted-foreground">History is paginated and open positions must reconcile before trades are saved. Cash records and orders are retained separately, not treated as trades. Full broker record export includes SL/TP and other fields returned by the provider. Stop automatic sync here; undeploy the account in MetaApi to stop provider hosting charges.</p>
  </CardContent></Card>;
}
