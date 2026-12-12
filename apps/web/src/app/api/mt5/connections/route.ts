import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { accounts, db } from "@/db";
import { handler, ok, requireValue } from "@/server/api";
import { passwordConfigured } from "@/server/auth";
import { newId, nowIso } from "@/server/ids";
import { deleteSetting, getSetting, setSetting } from "@/server/settings";

const tokenKey = (id: string) => "mt5-token:" + id;

export const GET = handler(() => ok({
  accounts: db.select().from(accounts).where(eq(accounts.broker, "mt5-bridge")).all().map((row) => ({
    id: row.id, name: row.name, currency: row.currency, lastSyncAt: row.lastSyncAt,
    enabled: Boolean(getSetting(tokenKey(row.id))), archived: Boolean(row.archivedAt),
  })),
}));

export const POST = handler(async (request: Request) => {
  requireValue(passwordConfigured(), "Set a journal password before enabling MT5 sync.");
  const body = await request.json() as { name?: string; currency?: string; accountId?: string; action?: string };
  let id: string;
  if (body.accountId) {
    const row = db.select().from(accounts).where(eq(accounts.id, body.accountId)).get();
    requireValue(row && row.broker === "mt5-bridge" && row.kind === "import" && !row.archivedAt, "MT5 account not found.");
    id = row.id;
    if (body.action === "revoke") {
      deleteSetting(tokenKey(id));
      return ok({ id, revoked: true });
    }
    requireValue(body.action === "rotate", "Invalid MT5 action.");
  } else {
    requireValue(typeof body.name === "string" && body.name.trim() && body.name.length <= 200, "Enter an account name.");
    requireValue(typeof body.currency === "string" && /^[A-Z]{3,8}$/.test(body.currency), "Enter the exact MT5 account currency.");
    id = newId();
    db.insert(accounts).values({ id, name: body.name.trim(), currency: body.currency, kind: "import", broker: "mt5-bridge", autoSync: false, createdAt: nowIso() }).run();
  }
  const token = randomBytes(32).toString("hex");
  setSetting(tokenKey(id), createHash("sha256").update(token).digest("hex"));
  return ok({ id, token });
});
