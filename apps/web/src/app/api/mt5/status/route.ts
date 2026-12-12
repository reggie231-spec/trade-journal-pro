import { handler, ok } from "@/server/api";
import { cloudSyncStatuses } from "@/server/mt5-cloud";

export const GET = handler(() => ok({ accounts: cloudSyncStatuses() }));
