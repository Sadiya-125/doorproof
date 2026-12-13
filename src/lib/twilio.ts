import { createHmac, timingSafeEqual } from "node:crypto";

export const twilioCreds = () => {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  return sid && token ? { sid, token } : null;
};

/** Synthetic customers have fictional numbers. When set, live messages and calls go to this real number instead. */
/** Bare E.164 number: tolerates a stored "whatsapp:" prefix, spaces or dashes, so the prefix is never doubled. */
export const e164 = (v: string | undefined | null) => (v ?? "").replace(/^\s*whatsapp:/i, "").replace(/[\s-]/g, "") || null;
export const testRecipient = () => e164(process.env.TWILIO_TEST_RECIPIENT);

export async function twilioPost(path: string, params: Record<string, string>) {
  const c = twilioCreds();
  if (!c) throw new Error("Twilio is not configured");
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${c.sid}/${path}`, {
    method: "POST",
    headers: { Authorization: "Basic " + Buffer.from(`${c.sid}:${c.token}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const json = (await res.json()) as { sid?: string; status?: string; message?: string };
  return { ok: res.ok, sid: json.sid ?? null, status: res.ok ? json.status ?? "queued" : `failed: ${json.message ?? res.status}` };
}

/** Public URL of the current request as Twilio saw it (Vercel sets the forwarded headers). */
export function publicUrl(req: Request) {
  const u = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? u.host;
  return `${proto}://${host}${u.pathname}${u.search}`;
}

/** Validates X-Twilio-Signature: base64(HMAC-SHA1(authToken, url + sorted key/value pairs)). */
export function validTwilioSignature(req: Request, params: URLSearchParams) {
  const c = twilioCreds();
  const sig = req.headers.get("x-twilio-signature");
  if (!c || !sig) return false;
  const keys = [...new Set(params.keys())].sort();
  const data = publicUrl(req) + keys.map((k) => k + params.getAll(k).join("")).join("");
  const expected = createHmac("sha1", c.token).update(data, "utf8").digest("base64");
  const a = Buffer.from(sig), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const twiml = (inner = "") =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`, { headers: { "Content-Type": "text/xml" } });

export const xmlEscape = (s: string) => s.replace(/[<>&'"]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[ch]!);
