import { after } from "next/server";
import { Mt5ProvisioningPending } from "@/lib/mt5-identity";
import { handler, ok, requireValue } from "@/server/api";
import { passwordConfigured } from "@/server/auth";
import { cloudConfigured, cloudConnections, createCloudConnection, setCloudAuto, syncCloud, disconnectCloud } from "@/server/mt5-cloud";
import { getSetting } from "@/server/settings";

export const GET = handler(() => ok({ configured: cloudConfigured(), accounts: cloudConnections() }));
export const POST = handler(async (request: Request) => {
  requireValue(passwordConfigured(), "Set a journal password first.");
  const body = await request.json() as { action?: string; id?: string; auto?: boolean };
  if (body.action === "create") {
    let connection;
    try { connection = await createCloudConnection(body); }
    catch (error) {
      if (error instanceof Mt5ProvisioningPending) return ok({ provisioning:true, retryAfterMs:error.retryAfterMs },{status:202});
      throw error;
    }
    setCloudAuto(connection.id, true);
    // Persist the connection before responding. Initial history retrieval is not
    // on the user's navigation critical path. The hosted poller retries after restart.
    after(async () => {
      try { await syncCloud(connection.id); } catch { /* syncCloud records the failure */ }
    });
    return ok({ ...connection, pending: true, message: "Connection saved. Importing trades automatically." });
  }
  requireValue(typeof body.id === "string" && cloudConnections().some(a => a.id === body.id), "MT5 account not found.");
  if (body.action === "disconnect") return ok(await disconnectCloud(body.id));
  if (body.action === "sync") return ok(await syncCloud(body.id));
  if (body.action === "auto") {
    requireValue(typeof body.auto === "boolean", "Invalid auto-sync setting.");
    setCloudAuto(body.id,body.auto);
    return ok({ updated:true });
  }
  if (body.action === "export") return ok({ history:JSON.parse(getSetting("mt5-cloud-raw:"+body.id) ?? "null") });
  return ok({ error:"Unknown action" },{status:400});
});
