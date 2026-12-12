/** Shared token format; no Node-only imports so middleware can validate it. */
export const AUTH_COOKIE = "journal_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

/** Password rotation or an independent session-secret rotation invalidates tokens. */
export const sessionSigningKey = (password: string, secret = ""): string =>
  JSON.stringify(["journal-session-v2", password, secret]);

export function parseSessionToken(token: string | undefined, now = Date.now()) {
  if (!token || token.length > 160) return null;
  const match = /^v2\.(\d{1,12})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(token);
  if (!match) return null;
  const expires = Number(match[1]);
  const current = Math.floor(now / 1000);
  if (!Number.isSafeInteger(expires) || expires <= current || expires > current + SESSION_MAX_AGE)
    return null;
  return { payload: `v2.${match[1]}.${match[2]}`, signature: match[3]! };
}

export async function verifyEdgeSession(
  token: string | undefined,
  password: string,
  secret = "",
): Promise<boolean> {
  if (!password) return true;
  const parsed = parseSessionToken(token);
  if (!parsed) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(sessionSigningKey(password, secret)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signature = Uint8Array.from(
    parsed.signature.match(/../g)!.map((pair) => Number.parseInt(pair, 16)),
  );
  return crypto.subtle.verify("HMAC", key, signature, encoder.encode(parsed.payload));
}
