// Known broker identities only. Never construct URLs from provider-supplied names.
const BROKERS = [
  { name: "Exness", domain: "exness.com", match: /exness/i },
  { name: "IC Markets", domain: "icmarkets.com", match: /ic[\s-]*markets|raw trading|international capital markets/i },
  { name: "FTMO", domain: "ftmo.com", match: /ftmo/i },
  { name: "Pepperstone", domain: "pepperstone.com", match: /pepperstone/i },
  { name: "XM", domain: "xm.com", match: /^(xm|trading point)/i },
  { name: "Deriv", domain: "deriv.com", match: /deriv/i },
  { name: "HFM", domain: "hfm.com", match: /^(hfm|hotforex|hf markets)/i },
  { name: "FBS", domain: "fbs.com", match: /^fbs/i },
  { name: "Tickmill", domain: "tickmill.com", match: /tickmill/i },
  { name: "FP Markets", domain: "fpmarkets.com", match: /fp[\s-]*markets|first prudential/i },
  { name: "Vantage", domain: "vantagemarkets.com", match: /vantage/i },
  { name: "AvaTrade", domain: "avatrade.com", match: /avatrade/i },
  { name: "OANDA", domain: "oanda.com", match: /oanda/i },
  { name: "RoboForex", domain: "roboforex.com", match: /roboforex/i },
  { name: "Octa", domain: "octa.com", match: /octa/i },
  { name: "Fusion Markets", domain: "fusionmarkets.com", match: /fusion[\s-]*markets/i },
];
export function brokerIdentity(server: string, reported?: string | null) {
  const known = BROKERS.find(b => b.match.test(server) || Boolean(reported && b.match.test(reported)));
  return known ? { name: known.name, domain: known.domain } : { name: reported?.trim() || server.split(/[-_]/)[0]?.trim() || "MetaTrader 5", domain: null };
}
export function mt5DashboardHref(id: string) {
  if (!id || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw new Error("Invalid journal account ID.");
  return "/?accounts=" + encodeURIComponent(id);
}
export class Mt5ProvisioningPending extends Error {
  constructor(public readonly retryAfterMs: number) { super("Broker connection is being prepared."); }
}
export function provisioningRetryMs(header: string | null, now = Date.now()) {
  const seconds = header && /^\d+$/.test(header) ? Number(header) * 1000 : header ? Date.parse(header) - now : NaN;
  return Number.isFinite(seconds) ? Math.min(300000, Math.max(5000, seconds)) : 60000;
}
