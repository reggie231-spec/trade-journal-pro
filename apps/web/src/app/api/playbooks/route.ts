import { asc, eq } from "drizzle-orm";
import { db, playbooks, trades } from "@/db";
import { handler, ok, RequestError } from "@/server/api";
import { parsePlaybookInput } from "@/lib/playbook-input";
import { newId, nowIso } from "@/server/ids";

export const GET = handler(() => {
  const rows = db.select().from(playbooks).orderBy(asc(playbooks.createdAt)).all();
  const counts = new Map<string, number>();
  for (const trade of db.select({ playbookId: trades.playbookId }).from(trades).all()) {
    if (trade.playbookId) counts.set(trade.playbookId, (counts.get(trade.playbookId) ?? 0) + 1);
  }
  return ok({
    playbooks: rows.map((row) => ({
      ...row,
      rules: JSON.parse(row.rulesJson) as string[],
      tradeCount: counts.get(row.id) ?? 0,
    })),
  });
});

export const POST = handler(async (request: Request) => {
  const raw: unknown = await request.json();
  let body;
  try {
    body = parsePlaybookInput(raw, true);
  } catch (error) {
    if (error instanceof RangeError) throw new RequestError(error.message);
    throw error;
  }
  const id = newId();
  db.insert(playbooks)
    .values({
      id,
      name: body.name!,
      description: body.description ?? "",
      rulesJson: JSON.stringify(body.rules ?? []),
      createdAt: nowIso(),
    })
    .run();
  return ok({ id });
});
