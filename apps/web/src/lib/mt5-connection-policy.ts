/** Connection timing is independent of full history retrieval. */
export const MT5_READINESS_INTERVAL_MS = 10000;
export const MT5_ESTABLISHED_INTERVAL_MS = 300000;
export function nextMt5AttemptAt(input: { lastAttempt: number; lastSuccess: number; retryAt: number; verified: boolean }) {
  return Math.max(input.retryAt, Math.max(input.lastAttempt,input.lastSuccess) +
    (input.verified && input.lastSuccess > 0 ? MT5_ESTABLISHED_INTERVAL_MS : MT5_READINESS_INTERVAL_MS));
}
/** A profile is selected only by an explicitly configured exact server match. */
export function profileForServer(server: string, raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const map: unknown = JSON.parse(raw);
  if (!map || typeof map !== "object" || Array.isArray(map)) throw new Error("Invalid MT5 provisioning profile configuration.");
  const entries = Object.entries(map);
  const matches = entries.filter(([key]) => key.trim().toLowerCase() === server.trim().toLowerCase());
  if (!matches.length) return undefined;
  if (matches.length !== 1 || typeof matches[0]![1] !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(matches[0]![1]))
    throw new Error("Invalid provisioning profile ID for this MT5 server.");
  return matches[0]![1];
}
/** Keep the sync lock until BOTH requests finish, even when one fails. */
export async function parallelPair<A,B>(a: Promise<A>, b: Promise<B>): Promise<[A,B]> {
  const [left,right] = await Promise.allSettled([a,b]);
  if (left.status === "rejected") throw left.reason;
  if (right.status === "rejected") throw right.reason;
  return [left.value,right.value];
}
