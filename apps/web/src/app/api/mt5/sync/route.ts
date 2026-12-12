import { createHash, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { accounts, db, executions } from "@/db";
import { bad, handler, ok, requireValue } from "@/server/api";
import { passwordConfigured } from "@/server/auth";
import { insertExecutions } from "@/server/executions";
import { nowIso } from "@/server/ids";
import { getSetting, setSetting } from "@/server/settings";
import { parseMt5History } from "@/lib/mt5-history";

export const POST = handler(async (request: Request) => {
  const id = request.headers.get("x-journal-account") ?? "";
  const token = request.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!passwordConfigured() || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || !token) return bad("Unauthorized", 401);
  const saved = getSetting("mt5-token:" + id);
  if (!saved || !/^[a-f0-9]{64}$/.test(saved) ||
      !timingSafeEqual(Buffer.from(saved, "hex"), createHash("sha256").update(token).digest()))
    return bad("Unauthorized", 401);
  const raw = await request.text();
  if (raw.length > 8_000_000) return bad("MT5 snapshot exceeds 8 MB.", 413);
  let history;
  try { history = parseMt5History(JSON.parse(raw)); }
  catch (error) { return bad(error instanceof RangeError ? error.message : "Invalid MT5 snapshot."); }
  const account = db.select().from(accounts).where(eq(accounts.id, id)).get();
  requireValue(account && account.broker === "mt5-bridge" && account.kind === "import" && !account.archivedAt, "MT5 account unavailable.");
  requireValue(account.currency === history.currency, "MT5 account currency differs from journal account currency.");
  const binding = JSON.stringify([history.login, history.server]);
  const oldBinding = getSetting("mt5-binding:" + id);
  requireValue(!oldBinding || oldBinding === binding, "Different MT5 account. Create a separate journal connection.");
  // Read all previous facts before any write. A full snapshot cannot silently lose or change deals.
  const incoming = new Map(history.rows.map((row) => [row.importMetadata!.id, row]));
  const existing = db.select().from(executions).where(eq(executions.accountId, id)).all();
  for (const row of existing) {
    const meta = row.importMetadataJson ? JSON.parse(row.importMetadataJson) : null;
    const next = incoming.get(meta?.id);
    requireValue(next && meta.group === next.importMetadata!.group &&
      row.symbol === next.symbol && row.side === next.side && row.quantity === next.quantity &&
      row.price === next.price && row.fee === next.fee && row.executedAt === next.executedAt &&
      row.assetClass === next.assetClass && meta.reportedGrossPnl === next.importMetadata!.reportedGrossPnl &&
      meta.order === next.importMetadata!.order,
      "Saved MT5 history differs from the full snapshot. Do not mix statement uploads with this account; use a separate connection for corrected history.");
  }
  const result = insertExecutions(id, history.rows, "sync", undefined, { preserveFees: true });
  setSetting("mt5-binding:" + id, binding);
  db.update(accounts).set({ lastSyncAt: nowIso() }).where(eq(accounts.id, id)).run();
  return ok({ ...result, ignoredNonTradeDeals: history.ignored });
}, { public: true });
