import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { parseSessionToken, SESSION_MAX_AGE, sessionSigningKey } from "../lib/session-token";
export { AUTH_COOKIE, SESSION_MAX_AGE } from "../lib/session-token";

export const passwordConfigured = (): boolean => Boolean(process.env.JOURNAL_PASSWORD);

const sign = (payload: string): string =>
  createHmac(
    "sha256",
    sessionSigningKey(process.env.JOURNAL_PASSWORD ?? "", process.env.JOURNAL_SESSION_SECRET ?? ""),
  )
    .update(payload)
    .digest("hex");

/** Each login has its own random nonce and a server-enforced expiration. */
export const sessionToken = (): string => {
  const expires = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE;
  const payload = `v2.${expires}.${randomBytes(16).toString("hex")}`;
  return `${payload}.${sign(payload)}`;
};

export const verifyPassword = (candidate: string): boolean => {
  const expected = Buffer.from(process.env.JOURNAL_PASSWORD ?? "", "utf8");
  const given = Buffer.from(candidate, "utf8");
  return expected.length === given.length && timingSafeEqual(expected, given);
};

export const verifySession = (token: string | undefined): boolean => {
  if (!passwordConfigured()) return true;
  const parsed = parseSessionToken(token);
  if (!parsed) return false;
  const expected = Buffer.from(sign(parsed.payload), "hex");
  const given = Buffer.from(parsed.signature, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
};
