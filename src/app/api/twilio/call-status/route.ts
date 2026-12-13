import { getDb } from "@/lib/db";
import { completeLiveCall } from "@/lib/calls";
import { twiml, validTwilioSignature } from "@/lib/twilio";

// Twilio voice status callback for masked calls. Signature-validated.
export async function POST(req: Request) {
  const params = new URLSearchParams(await req.text());
  if (!validTwilioSignature(req, params)) return new Response("Invalid signature", { status: 403 });
  const callId = new URL(req.url).searchParams.get("callId");
  if (!callId) return new Response("Missing callId", { status: 400 });
  const db = await getDb();
  await completeLiveCall(db, callId, params.get("CallStatus") ?? "", Number(params.get("CallDuration") ?? 0));
  return twiml();
}
