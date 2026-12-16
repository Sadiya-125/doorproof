import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Short-lived signed tokens for callers that have no Clerk session: the Vapi server calling our tools
 * on behalf of a signed-in user, and a customer opening the confirmation link sent to their WhatsApp.
 */
const secret = () => process.env.ASSISTANT_SECRET?.trim() || null;
export const tokensEnabled = () => !!secret();

const mac = (kind: string, body: string, key: string) => createHmac("sha256", key).update(`${kind}.${body}`).digest("base64url");

export function signToken(kind: string, data: Record<string, unknown>, ttlSeconds: number): string {
  const key = secret();
  if (!key) throw new Error("ASSISTANT_SECRET is not set");
  const body = Buffer.from(JSON.stringify({ ...data, exp: Math.floor(Date.now() / 1000) + ttlSeconds })).toString("base64url");
  // "~" keeps the token URL-safe without looking like a file extension, which the auth proxy would skip.
  return `${body}~${mac(kind, body, key)}`;
}

/** Returns the signed data, or null when the token is forged, expired or was issued for another purpose. */
export function readToken<T>(kind: string, token: string | null | undefined): T | null {
  const key = secret();
  const [body, sig] = (token ?? "").split("~");
  if (!key || !body || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(mac(kind, body, key));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const data = JSON.parse(Buffer.from(body, "base64url").toString()) as T & { exp: number };
  return data.exp > Date.now() / 1000 ? data : null;
}
