"use client";
import { useState } from "react";
import { brokerIdentity } from "@/lib/mt5-identity";

/** Use official-site icons only for allowlisted brokers. Unknown/failed icons get initials. */
export function BrokerLogo({ server, broker, size = "normal" }: { server: string; broker?: string | null; size?: "small" | "normal" }) {
  const { name, domain } = brokerIdentity(server, broker);
  const [failed, setFailed] = useState<string | null>(null);
  const icon = domain ? "https://" + domain + "/favicon.ico" : null;
  return <span className={(size === "small" ? "h-5 w-5 text-[9px]" : "h-10 w-10 text-xs") + " inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-white font-bold text-slate-800"} title={name}>
    {icon && failed !== icon ? <img src={icon} alt={name} className="h-4/5 w-4/5 object-contain" referrerPolicy="no-referrer" onError={() => setFailed(icon)} /> : <span aria-label={name}>{name.slice(0, 2).toUpperCase()}</span>}
  </span>;
}
