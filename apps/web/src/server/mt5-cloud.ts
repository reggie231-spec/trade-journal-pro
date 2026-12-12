import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { accounts, db, executions } from "@/db";
import { requireValue } from "./api";
import { insertExecutions } from "./executions";
import { newId, nowIso } from "./ids";
import { getSetting, setSetting } from "./settings";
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
  if (response.status === 202) throw new Error("Provider is still provisioning or synchronizing. Retry later with the same details.");
  if (response.status !== expected) throw new Error("MetaApi request rejected (HTTP " + response.status + "). Check your provider account, credentials, region or quota.");
  return response.json();
};
const uuid = (v: unknown): string => {
  if (typeof v !== "string" || !/^[a-f0-9-]{36}$/i.test(v)) throw new Error("Invalid MetaApi account ID.");
  return v;
};

interface CloudConnection { providerId: string; login: string; server: string; name: string; auto: boolean; }
const key = (id: string) => "mt5-cloud:" + id;
const config = (id: string): CloudConnection => {
  const raw = getSetting(key(id));
  requireValue(raw, "Cloud MT5 connection not found.");
  return JSON.parse(raw) as CloudConnection;
};
export const cloudConnections = () => db.select().from(accounts).where(eq(accounts.broker, "mt5-cloud")).all().filter(a => !a.archivedAt).map(a => {
  const c = config(a.id);
  return { id:a.id, name:a.name, login:c.login, server:c.server, currency:a.currency, auto:c.auto, lastSyncAt:a.lastSyncAt, snapshot:a.snapshotJson ? JSON.parse(a.snapshotJson) : null, error:getSetting("mt5-cloud-error:"+a.id) };
});
export async function createCloudConnection(value: unknown) {
  const b = object(value);
  requireValue(b.consent === true, "Confirm the provider credential sharing and possible charges.");
  requireValue(typeof b.login === "string" && /^[1-9]\d{0,19}$/.test(b.login), "Enter the MT5 login ID.");
  requireValue(typeof b.server === "string" && b.server.trim() && b.server.length <= 200, "Enter the exact broker server.");
  requireValue(typeof b.password === "string" && b.password.length > 0 && b.password.length <= 256, "Enter the investor password.");
  const login = b.login, server = b.server.trim();
  const name = typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0,100) : "MT5 " + login;
  const existing = cloudConnections().find(a => a.login === login && a.server === server);
  if (existing) return { id: existing.id };
  const transactionKey = "mt5-provision:" + createHash("sha256").update(login + ":" + server).digest("hex");
  const transaction = getSetting(transactionKey) ?? randomBytes(16).toString("hex");
  setSetting(transactionKey, transaction);
  const data = object(await request(provision, {method:"POST", headers:{"transaction-id":transaction}, body:JSON.stringify({login,server,password:b.password,name,platform:"mt5",type:"cloud-g2",magic:0,manualTrades:true})},201));
  const providerId = uuid(data.id);
  const id = newId();
  db.transaction(() => {
    // Currency is determined from the provider on first successful sync.
    db.insert(accounts).values({id,name,broker:"mt5-cloud",kind:"import",currency:"USD",autoSync:false,createdAt:nowIso()}).run();
    setSetting(key(id),JSON.stringify({providerId,login,server,name,auto:false}));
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
    const a = db.select().from(accounts).where(eq(accounts.id,id)).get();
    requireValue(a && a.broker === "mt5-cloud" && !a.archivedAt, "MT5 account unavailable.");
    const p = object(await request(provision + "/" + uuid(c.providerId)));
    requireValue(p.connectionStatus === "CONNECTED", "MT5 provider is not connected yet. Check your provider dashboard.");
    requireValue(typeof p.region === "string" && /^[a-z0-9-]{1,40}$/.test(p.region), "Invalid provider region.");
    const base = "https://mt-client-api-v1." + p.region + ".agiliumtrade.ai/users/current/accounts/" + uuid(c.providerId);
    const info = object(await request(base + "/account-information"));
    requireValue(info.investorMode === true && info.platform === "mt5", "Provider has not confirmed MT5 investor-only access. Disconnect and use the investor password.");
    requireValue(String(info.login) === c.login && info.server === c.server, "Provider account identity differs from connection.");
    requireValue(typeof info.currency === "string" && /^[A-Za-z]{3,8}$/.test(info.currency), "Unknown account currency.");
    const currency = info.currency.toUpperCase();
    const end = new Date().toISOString();
    const range = "/time/1970-01-01T00:00:00.000Z/" + end;
    const deals = await readAllPages(offset => request(base + "/history-deals" + range + "?limit=1000&offset=" + offset));
    const orders = await readAllPages(offset => request(base + "/history-orders" + range + "?limit=1000&offset=" + offset));
    const positions = await request(base + "/positions");
    const pendingOrders = await request(base + "/orders");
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
      requireValue(current && !current.archivedAt && config(id).providerId === c.providerId, "Connection changed during sync.");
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
      return inserted;
    });
    return { ...result, snapshot };
  } catch (e) {
    setSetting("mt5-cloud-error:"+id,e instanceof Error ? e.message : "MT5 sync failed");
    throw e;
  } finally { active.delete(id); }
}

export function setCloudAuto(id:string, auto:boolean) {
  const c = config(id);
  setSetting(key(id),JSON.stringify({...c,auto}));
}
export async function pollCloud() {
  if (!cloudConfigured()) return;
  for (const account of cloudSyncStatuses()) {
    if (!account.auto || active.has(account.id)) continue;
    const lastAttempt = attempts.get(account.id) ?? 0;
    const lastSuccess = account.lastSyncAt ? Date.parse(account.lastSyncAt) : 0;
    // Retry initial provisioning once a minute; established accounts every five minutes.
    const interval = account.lastSyncAt ? 300000 : 60000;
    if (Date.now() - Math.max(lastAttempt, lastSuccess || 0) < interval) continue;
    try { await syncCloud(account.id); } catch { /* last error is stored, no credential logging */ }
  }
}
