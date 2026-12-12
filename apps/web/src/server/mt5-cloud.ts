import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { accounts, db, executions } from "@/db";
import { requireValue } from "./api";
import { insertExecutions } from "./executions";
import { newId, nowIso } from "./ids";
import { deleteSetting, getSetting, setSetting } from "./settings";
import { brokerIdentity, Mt5ProvisioningPending, provisioningRetryMs } from "@/lib/mt5-identity";
import { nextMt5AttemptAt, parallelPair, profileForServer } from "@/lib/mt5-connection-policy";
import { normalizeCloudHistory, object, number, readAllPages } from "@/lib/mt5-cloud-history";

const provision = "https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai/users/current/accounts";
export const cloudConfigured = () => Boolean(process.env.METAAPI_TOKEN?.trim());
const request = async (url: string, init: RequestInit = {}, expected = 200): Promise<unknown> => {
  const token = process.env.METAAPI_TOKEN?.trim();
  requireValue(token, "Configure METAAPI_TOKEN in Railway before connecting.");
  const headers = new Headers(init.headers);
  headers.set("auth-token", token);
  headers.set("accept", "application/json");
  headers.set("content-type", "application/json");
  const response = await fetch(url, { ...init, headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(60000) });
  if (response.status === 202 || response.status === 429) throw new Mt5ProvisioningPending(provisioningRetryMs(response.headers.get("Retry-After")));
  if (init.method === "DELETE" && response.status === 404) return null;
  if (response.status !== expected) {
    if (response.status === 400) {
      const body = await response.json().catch(() => null);
      const code = typeof body?.details === "string" ? body.details : body?.details?.code;
      if (code === "E_AUTH") throw new Error("MT5 rejected the login or investor password. Check your account details.");
      if (code === "E_SRV_NOT_FOUND") throw new Error("Broker server not found. Enter the exact server from MT5.");
    }
    throw new Error("MetaApi request rejected (HTTP " + response.status + "). Check your provider account, credentials, region or quota.");
  }
  return response.status === 204 ? null : response.json();
};
const uuid = (v: unknown): string => {
  if (typeof v !== "string" || !/^[a-f0-9-]{36}$/i.test(v)) throw new Error("Invalid MetaApi account ID.");
  return v;
};

interface CloudConnection { providerId: string; login: string; server: string; name: string; auto: boolean; disconnected?: boolean; brokerName?: string; verified?: boolean; }
const provisionKey = (login:string, server:string) => "mt5-provision:" + createHash("sha256").update(login + ":" + server).digest("hex");
const key = (id: string) => "mt5-cloud:" + id;
const config = (id: string): CloudConnection => {
  const raw = getSetting(key(id));
  requireValue(raw, "Cloud MT5 connection not found.");
  return JSON.parse(raw) as CloudConnection;
};
export const cloudConnections = () => db.select().from(accounts).where(eq(accounts.broker, "mt5-cloud")).all().filter(a => !a.archivedAt).map(a => {
  const c = config(a.id);
  return { id:a.id, name:a.name, login:c.login, server:c.server, brokerName:brokerIdentity(c.server,c.brokerName).name, disconnected:Boolean(c.disconnected), verified:Boolean(c.verified ?? a.lastSyncAt) && !c.disconnected, currency:a.currency, auto:c.auto, lastSyncAt:a.lastSyncAt, snapshot:a.snapshotJson ? JSON.parse(a.snapshotJson) : null, error:getSetting("mt5-cloud-error:"+a.id) };
});
export async function createCloudConnection(value: unknown) {
  const b = object(value);
  requireValue(b.consent === true, "Confirm the provider credential sharing and possible charges.");
  requireValue(typeof b.login === "string" && /^[1-9]\d{0,19}$/.test(b.login), "Enter the MT5 login ID.");
  requireValue(typeof b.server === "string" && b.server.trim() && b.server.length <= 200, "Enter the exact broker server.");
  requireValue(typeof b.password === "string" && b.password.length > 0 && b.password.length <= 256, "Enter the investor password.");
  const login = b.login, server = b.server.trim();
  const name = typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0,100) : brokerIdentity(server).name + " · " + login;
  const existing = cloudConnections().find(a => a.login === login && a.server === server);
  if (existing && !existing.disconnected) return { id: existing.id };
  if (existing) requireValue(!active.has(existing.id), "Account connection operation in progress.");
  const transactionKey = provisionKey(login,server);
  const transaction = getSetting(transactionKey) ?? randomBytes(16).toString("hex");
  const retryAt = Number(getSetting(transactionKey+":retryAt") ?? 0);
  if (retryAt > Date.now()) throw new Mt5ProvisioningPending(retryAt-Date.now());
  const provisioningProfileId = profileForServer(server,process.env.METAAPI_SERVER_PROFILES);
  setSetting(transactionKey, transaction);
  let data: Record<string,unknown>;
  try {
    data = object(await request(provision, {method:"POST", headers:{"transaction-id":transaction}, body:JSON.stringify({login,server,password:b.password,name,platform:"mt5",type:"cloud-g2",magic:0,manualTrades:true,...(provisioningProfileId ? {provisioningProfileId} : {})})},201));
  } catch (error) {
    if (error instanceof Mt5ProvisioningPending) setSetting(transactionKey+":retryAt",String(Date.now()+error.retryAfterMs));
    throw error;
  }
  deleteSetting(transactionKey+":retryAt");
  const providerId = uuid(data.id);
  const id = existing?.id ?? newId();
  db.transaction(() => {
    // Currency is determined from the provider on first successful sync.
    if (!existing) db.insert(accounts).values({id,name,broker:"mt5-cloud",kind:"import",currency:"USD",autoSync:false,createdAt:nowIso()}).run();
    setSetting(key(id),JSON.stringify({providerId,login,server,name,auto:false,disconnected:false,verified:false}));
    setSetting("mt5-cloud-error:"+id,"");
  });
  return { id };
}
// Shared across the route and instrumentation bundles in a single Node process.
const runtime = globalThis as typeof globalThis & {
  __journalMt5Active?: Set<string>;
  __journalMt5Attempts?: Map<string, number>;
};
const active = runtime.__journalMt5Active ??= new Set<string>();
const attempts = runtime.__journalMt5Attempts ??= new Map<string, number>();

export function cloudSyncStatuses() {
  return db.select({
    id: accounts.id, name: accounts.name, archivedAt: accounts.archivedAt,
    lastSyncAt: accounts.lastSyncAt,
  }).from(accounts).where(eq(accounts.broker, "mt5-cloud")).all()
    .filter(account => !account.archivedAt)
    .map(account => ({
      id: account.id,
      name: account.name,
      lastSyncAt: account.lastSyncAt,
      auto: config(account.id).auto,
      server: config(account.id).server,
      brokerName: brokerIdentity(config(account.id).server,config(account.id).brokerName).name,
      login: config(account.id).login,
      disconnected: Boolean(config(account.id).disconnected),
      verified: Boolean(config(account.id).verified ?? account.lastSyncAt) && !config(account.id).disconnected,
      verifiedAt: getSetting("mt5-verified-at:"+account.id),
      syncing: active.has(account.id),
      error: getSetting("mt5-cloud-error:" + account.id) || null,
    }));
}
export async function syncCloud(id: string) {
  requireValue(!active.has(id), "Sync already in progress.");
  active.add(id);
  attempts.set(id, Date.now());
  try {
    const c = config(id);
    requireValue(!c.disconnected, "Reconnect the MT5 account first.");
    const a = db.select().from(accounts).where(eq(accounts.id,id)).get();
    requireValue(a && a.broker === "mt5-cloud" && !a.archivedAt, "MT5 account unavailable.");
    const p = object(await request(provision + "/" + uuid(c.providerId)));
    if (p.connectionStatus !== "CONNECTED") {
      if (config(id).verified) setSetting(key(id),JSON.stringify({...config(id),verified:false}));
      throw new Mt5ProvisioningPending(10000);
    }
    requireValue(typeof p.region === "string" && /^[a-z0-9-]{1,40}$/.test(p.region), "Invalid provider region.");
    const base = "https://mt-client-api-v1." + p.region + ".agiliumtrade.ai/users/current/accounts/" + uuid(c.providerId);
    const info = object(await request(base + "/account-information"));
    requireValue(info.investorMode === true && info.platform === "mt5", "Provider has not confirmed MT5 investor-only access. Disconnect and use the investor password.");
    requireValue(String(info.login) === c.login && info.server === c.server, "Provider account identity differs from connection.");
    requireValue(typeof info.currency === "string" && /^[A-Za-z]{3,8}$/.test(info.currency), "Unknown account currency.");
    const currency = info.currency.toUpperCase();
    const verifiedBroker = brokerIdentity(c.server, typeof info.broker === "string" ? info.broker : null).name;
    // Verified login is separate from successful history import.
    setSetting(key(id),JSON.stringify({...config(id),verified:true,brokerName:verifiedBroker}));
    if (!getSetting("mt5-verified-at:"+id)) setSetting("mt5-verified-at:"+id,nowIso());
    setSetting("mt5-cloud-error:"+id,"");
    if (a.name === "MT5 " + c.login) db.update(accounts).set({name:verifiedBroker + " · " + c.login}).where(eq(accounts.id,id)).run();
    const end = new Date().toISOString();
    const range = "/time/1970-01-01T00:00:00.000Z/" + end;
    const [deals,orders] = await parallelPair(
      readAllPages(offset => request(base + "/history-deals" + range + "?limit=1000&offset=" + offset)),
      readAllPages(offset => request(base + "/history-orders" + range + "?limit=1000&offset=" + offset)),
    );
    const [positions,pendingOrders] = await parallelPair(request(base + "/positions"),request(base + "/orders"));
    requireValue(Array.isArray(positions) && Array.isArray(pendingOrders), "Invalid provider positions or orders.");
    const { history, cash, cashTotal } = normalizeCloudHistory(c.login,c.server,currency,deals);
    const held = new Map<string,number>();
    for (const row of history.rows) {
      const group = row.importMetadata!.group!;
      held.set(group,(held.get(group) ?? 0) + row.quantity * (row.side === "buy" ? 1 : -1));
    }
    const actual = new Map<string,number>();
    for (const value of positions) {
      const position = object(value);
      requireValue(typeof position.id === "string" && ["POSITION_TYPE_BUY","POSITION_TYPE_SELL"].includes(String(position.type)), "Invalid provider position.");
      const group = "mt5-position:" + position.id;
      requireValue(!actual.has(group), "Duplicate provider position.");
      actual.set(group,number(position.volume) * (position.type === "POSITION_TYPE_BUY" ? 1 : -1));
    }
    for (const group of new Set([...held.keys(),...actual.keys()]))
      requireValue(Math.abs((held.get(group) ?? 0) - (actual.get(group) ?? 0)) < 1e-8, "Open positions do not reconcile with deal history. Retry after broker activity settles; no trades saved.");
    const finalInfo = object(await request(base + "/account-information"));
    requireValue(finalInfo.investorMode === true && String(finalInfo.login) === c.login && finalInfo.balance === info.balance && finalInfo.currency === info.currency, "Account balance or identity changed during history retrieval; retry before saving.");
    const equity = number(finalInfo.equity), balance = number(finalInfo.balance);
    const incoming = new Map(history.rows.map(r => [r.importMetadata!.id,r]));
    const snapshot = { equity,balance,credit:number(finalInfo.credit),margin:number(finalInfo.margin),freeMargin:number(finalInfo.freeMargin),positions,pendingOrders,dealCount:deals.length,orderCount:orders.length,cashCount:cash.length,cashTotal,tradeDeals:history.rows.length, missingCommissionFields: deals.filter(d => (d.type === "DEAL_TYPE_BUY" || d.type === "DEAL_TYPE_SELL") && d.commission === undefined).length, missingSwapFields: deals.filter(d => (d.type === "DEAL_TYPE_BUY" || d.type === "DEAL_TYPE_SELL") && d.swap === undefined).length, fetchedAt:end };
    const result = db.transaction(() => {
      const current = db.select().from(accounts).where(eq(accounts.id,id)).get();
      requireValue(current && !current.archivedAt && !config(id).disconnected && config(id).providerId === c.providerId, "Connection changed during sync.");
      const previous = getSetting("mt5-cloud-raw:"+id);
      if (previous) {
        const prior = JSON.parse(previous) as { deals: Record<string,unknown>[]; orders: Record<string,unknown>[] };
        for (const [oldRows,newRows] of [[prior.deals,deals],[prior.orders,orders]] as const) {
          const ids = new Set(newRows.map(row=>row.id));
          requireValue(oldRows.every(row=>ids.has(row.id)), "Previously retrieved broker records are missing. History may be incomplete; no trades saved.");
        }
      }
      const stored = db.select().from(executions).where(eq(executions.accountId,id)).all();
      requireValue(!stored.length || current.currency === currency,"Account currency changed; no trades saved.");
      for (const row of stored) {
        const meta = row.importMetadataJson ? JSON.parse(row.importMetadataJson) : null;
        const next = incoming.get(meta?.id);
        requireValue(next && row.symbol === next.symbol && row.side === next.side && row.quantity === next.quantity && row.price === next.price && row.fee === next.fee && row.executedAt === next.executedAt && meta.group === next.importMetadata!.group && meta.order === next.importMetadata!.order && meta.reportedGrossPnl === next.importMetadata!.reportedGrossPnl, "Saved history differs from the broker. Reconciliation required; no trades saved.");
      }
      db.update(accounts).set({currency}).where(eq(accounts.id,id)).run();
      const inserted = insertExecutions(id,history.rows,"sync",undefined,{preserveFees:true});
      requireValue(inserted.skipped === 0,"A deal could not be saved; no trades saved.");
      setSetting("mt5-cloud-raw:"+id,JSON.stringify({deals,orders,positions,pendingOrders,account:finalInfo,fetchedAt:end}));
      db.update(accounts).set({lastSyncAt:nowIso(),snapshotJson:JSON.stringify(snapshot)}).where(eq(accounts.id,id)).run();
      setSetting("mt5-cloud-error:"+id,"");
      deleteSetting("mt5-cloud-retry:"+id);
      return inserted;
    });
    return { ...result, snapshot };
  } catch (e) {
    if (e instanceof Mt5ProvisioningPending) {
      setSetting("mt5-cloud-retry:"+id,String(Date.now()+e.retryAfterMs));
      setSetting("mt5-cloud-error:"+id,"");
    } else setSetting("mt5-cloud-error:"+id,e instanceof Error ? e.message : "MT5 sync failed");
    throw e;
  } finally { active.delete(id); }
}

export function setCloudAuto(id:string, auto:boolean) {
  const c = config(id);
  requireValue(!c.disconnected, "Reconnect the MT5 account first.");
  setSetting(key(id),JSON.stringify({...c,auto}));
}
export async function pollCloud() {
  if (!cloudConfigured()) return;
  for (const account of cloudSyncStatuses()) {
    if (!account.auto || active.has(account.id)) continue;
    const lastAttempt = attempts.get(account.id) ?? 0;
    const lastSuccess = account.lastSyncAt ? Date.parse(account.lastSyncAt) : 0;
    const retryAt = Number(getSetting("mt5-cloud-retry:"+account.id) ?? 0);
    if (Date.now() < nextMt5AttemptAt({lastAttempt,lastSuccess:lastSuccess||0,retryAt:retryAt||0,verified:account.verified})) continue;
    try { await syncCloud(account.id); } catch { /* last error is stored, no credential logging */ }
  }
}

/** Remove only the provider's API resource; all local trades and notes survive. */
export async function disconnectCloud(id:string) {
  const c = config(id);
  if (c.disconnected) return { disconnected:true };
  requireValue(!active.has(id), "Sync is in progress. Try disconnecting when it finishes.");
  active.add(id);
  setSetting(key(id), JSON.stringify({...c,auto:false}));
  try {
    await request(provision + "/" + uuid(c.providerId) + "?executeForAllReplicas=true", {method:"DELETE"},204);
    db.transaction(() => {
      setSetting(key(id),JSON.stringify({...c,providerId:"",auto:false,disconnected:true,verified:false}));
      deleteSetting(provisionKey(c.login,c.server));
      deleteSetting(provisionKey(c.login,c.server)+":retryAt");
      deleteSetting("mt5-cloud-retry:"+id);
      deleteSetting("mt5-verified-at:"+id);
      setSetting("mt5-cloud-error:"+id,"");
    });
    attempts.delete(id);
    return { disconnected:true };
  } catch(e) {
    setSetting("mt5-cloud-error:"+id,"Disconnect not confirmed. Sync is paused; retry disconnect or check MetaApi.");
    throw e;
  } finally { active.delete(id); }
}
export function cloudAccountIdentity(id:string) {
  const raw = getSetting(key(id));
  if (!raw) return null;
  const c = JSON.parse(raw) as CloudConnection;
  return { server:c.server, brokerName:brokerIdentity(c.server,c.brokerName).name, disconnected:Boolean(c.disconnected) };
}
