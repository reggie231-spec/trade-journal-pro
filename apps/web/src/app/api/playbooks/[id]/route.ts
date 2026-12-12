import { eq } from "drizzle-orm";
import { db, playbooks, trades } from "@/db";
import { bad, handler, ok, RequestError } from "@/server/api";
import { parsePlaybookInput } from "@/lib/playbook-input";

type Params = { params: Promise<{ id: string }> };

export const PATCH = handler(async (request: Request, { params }: Params) => {
  const { id } = await params;
  const existing = db.select().from(playbooks).where(eq(playbooks.id, id)).get();
  if (!existing) return bad("Playbook not found", 404);
  const raw: unknown = await request.json();
  let body;
  try {
    body = parsePlaybookInput(raw, false);
  } catch (error) {
    if (error instanceof RangeError) throw new RequestError(error.message);
    throw error;
  }
  db.update(playbooks)
    .set({
      name: body.name ?? existing.name,
      description: body.description ?? existing.description,
      rulesJson: body.rules ? JSON.stringify(body.rules) : existing.rulesJson,
    })
    .where(eq(playbooks.id, id))
    .run();
  return ok({ updated: true });
});

export const DELETE = handler(async (_request: Request, { params }: Params) => {
  const { id } = await params;
  db.transaction((tx) => {
    tx.update(trades).set({ playbookId: null }).where(eq(trades.playbookId, id)).run();
    tx.delete(playbooks).where(eq(playbooks.id, id)).run();
  });
  return ok({ deleted: true });
});
