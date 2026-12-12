import { handler, ok, requireValue } from "@/server/api";
import { passwordConfigured } from "@/server/auth";
import { cloudConfigured, cloudConnections, createCloudConnection, setCloudAuto, syncCloud } from "@/server/mt5-cloud";
import { getSetting } from "@/server/settings";

export const GET = handler(() => ok({ configured: cloudConfigured(), accounts: cloudConnections() }));
export const POST = handler(async (request: Request) => {
  requireValue(passwordConfigured(), "Set a journal password first.");
  const body = await request.json() as { action?: string; id?: string; auto?: boolean };
  if (body.action === "create") return ok(await createCloudConnection(body));
  requireValue(typeof body.id === "string" && cloudConnections().some(a => a.id === body.id), "MT5 account not found.");
  if (body.action === "sync") return ok(await syncCloud(body.id));
  if (body.action === "auto") {
    requireValue(typeof body.auto === "boolean", "Invalid auto-sync setting.");
    setCloudAuto(body.id,body.auto);
    return ok({ updated:true });
  }
  if (body.action === "export") return ok({ history:JSON.parse(getSetting("mt5-cloud-raw:"+body.id) ?? "null") });
  return ok({ error:"Unknown action" },{status:400});
});
