import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { communicationLogs } from "@/lib/db/schema";
import { twiml, validTwilioSignature } from "@/lib/twilio";

// Twilio message status callback: records the real delivery outcome (and error code) on the communication log.
export async function POST(req: Request) {
  const params = new URLSearchParams(await req.text());
  if (!validTwilioSignature(req, params)) return new Response("Invalid signature", { status: 403 });
  const sid = params.get("MessageSid");
  const status = params.get("MessageStatus");
  if (!sid || !status) return new Response("Missing MessageSid or MessageStatus", { status: 400 });
  const code = params.get("ErrorCode");
  const db = await getDb();
  // Callbacks can arrive out of order; never move a message back to an earlier state.
  const rank = (x: string) => ({ queued: 0, accepted: 0, sending: 1, sent: 2, delivered: 3, read: 4, undelivered: 5, failed: 5 } as Record<string, number>)[x.split(" ")[0]] ?? 0;
  const [cur] = await db.select({ status: communicationLogs.status }).from(communicationLogs).where(eq(communicationLogs.providerId, sid));
  if (cur && rank(cur.status) > rank(status)) return twiml();
  await db.update(communicationLogs).set({ status: code ? `${status} (error ${code})` : status }).where(eq(communicationLogs.providerId, sid));
  return twiml();
}
