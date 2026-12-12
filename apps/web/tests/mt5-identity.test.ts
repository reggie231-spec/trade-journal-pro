import { describe, expect, it } from "vitest";
import { brokerIdentity, mt5DashboardHref, provisioningRetryMs } from "../src/lib/mt5-identity";
describe("MT5 connection identity", () => {
  it("recognizes broker servers and confirmed broker names", () => {
    expect(brokerIdentity("Exness-MT5Real7")).toEqual({name:"Exness",domain:"exness.com"});
    expect(brokerIdentity("ICMarketsSC-Demo").name).toBe("IC Markets");
    expect(brokerIdentity("unrecognized", "True ECN Trading Ltd").name).toBe("True ECN Trading Ltd");
    expect(brokerIdentity("unknown-server").domain).toBeNull();
  });
  it("uses a safe account-selected dashboard URL", () => {
    expect(mt5DashboardHref("journal-123")).toBe("/?accounts=journal-123");
    expect(()=>mt5DashboardHref("https://elsewhere.com")).toThrow();
  });
  it("honors both forms of provider retry-after", () => {
    expect(provisioningRetryMs("60")).toBe(60000);
    expect(provisioningRetryMs(new Date(70000).toUTCString(),10000)).toBe(60000);
    expect(provisioningRetryMs(null)).toBe(60000);
  });
});
