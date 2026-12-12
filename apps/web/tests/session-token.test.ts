import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionToken, verifySession } from "../src/server/auth";
import { parseSessionToken, SESSION_MAX_AGE, verifyEdgeSession } from "../src/lib/session-token";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("expiring signed journal sessions", () => {
  it("issues unique tokens and rejects forged signatures", () => {
    vi.stubEnv("JOURNAL_PASSWORD", "test-password");
    const first = sessionToken();
    const second = sessionToken();
    expect(first).not.toBe(second);
    expect(verifySession(first)).toBe(true);
    expect(verifySession(second)).toBe(true);
    const last = first.endsWith("0") ? "1" : "0";
    expect(verifySession(first.slice(0, -1) + last)).toBe(false);
    expect(verifySession("a".repeat(64))).toBe(false);
  });

  it("expires tokens server-side", () => {
    vi.stubEnv("JOURNAL_PASSWORD", "test-password");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const token = sessionToken();
    expect(verifySession(token)).toBe(true);
    vi.setSystemTime(Date.now() + SESSION_MAX_AGE * 1000);
    expect(parseSessionToken(token)).toBeNull();
    expect(verifySession(token)).toBe(false);
  });

  it("invalidates sessions when the independent secret changes", () => {
    vi.stubEnv("JOURNAL_PASSWORD", "test-password");
    vi.stubEnv("JOURNAL_SESSION_SECRET", "first");
    const token = sessionToken();
    expect(verifySession(token)).toBe(true);
    vi.stubEnv("JOURNAL_SESSION_SECRET", "second");
    expect(verifySession(token)).toBe(false);
  });

  it("uses the same token format in the edge and Node validators", async () => {
    vi.stubEnv("JOURNAL_PASSWORD", "test-password");
    vi.stubEnv("JOURNAL_SESSION_SECRET", "secret");
    const token = sessionToken();
    expect(await verifyEdgeSession(token, "test-password", "secret")).toBe(true);
    expect(await verifyEdgeSession(token, "test-password", "wrong")).toBe(false);
    expect(await verifyEdgeSession(token, "wrong", "secret")).toBe(false);
    expect(await verifyEdgeSession(undefined, "test-password")).toBe(false);
  });
});
