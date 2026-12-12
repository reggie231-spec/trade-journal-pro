import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({
  after: vi.fn(),
  create: vi.fn(),
  auto: vi.fn(),
  sync: vi.fn(),
}));
vi.mock("next/server", () => ({ after: state.after }));
vi.mock("@/server/api", () => ({
  handler: (fn: unknown) => fn,
  ok: (value: unknown) => Response.json(value),
  requireValue: (condition: unknown, message: string) => { if (!condition) throw new Error(message); },
}));
vi.mock("@/server/auth", () => ({ passwordConfigured: () => true }));
vi.mock("@/server/settings", () => ({ getSetting: () => null }));
vi.mock("@/server/mt5-cloud", () => ({
  cloudConfigured: () => true,
  cloudConnections: () => [],
  createCloudConnection: state.create,
  setCloudAuto: state.auto,
  syncCloud: state.sync,
}));
import { POST } from "../src/app/api/mt5/cloud/route";

describe("fast MT5 onboarding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.create.mockResolvedValue({ id: "new-mt5" });
    state.sync.mockResolvedValue({});
  });
  it("returns a saved account before fetching history and schedules initial sync", async () => {
    const result = await POST(new Request("https://example.com/api/mt5/cloud", {
      method: "POST", body: JSON.stringify({ action: "create", consent: true }),
    }));
    expect(await result.json()).toMatchObject({ id: "new-mt5", pending: true });
    expect(state.auto).toHaveBeenCalledWith("new-mt5", true);
    expect(state.sync).not.toHaveBeenCalled();
    expect(state.after).toHaveBeenCalledTimes(1);
    await state.after.mock.calls[0]![0]();
    expect(state.sync).toHaveBeenCalledWith("new-mt5");
  });
  it("does not schedule sync if provisioning fails", async () => {
    state.create.mockRejectedValueOnce(new Error("Provider rejected connection"));
    await expect(POST(new Request("https://example.com/api/mt5/cloud", {
      method: "POST", body: JSON.stringify({ action: "create" }),
    }))).rejects.toThrow("Provider rejected connection");
    expect(state.after).not.toHaveBeenCalled();
    expect(state.auto).not.toHaveBeenCalled();
  });
});
