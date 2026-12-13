import { eq } from "drizzle-orm";
import type { DB } from "./db";
import { callLogs, customers, shipments } from "./db/schema";
import { newId } from "./ids";
import { appendEvent } from "./ledger";
import { testRecipient, twilioCreds, twilioPost, xmlEscape } from "./twilio";

export const voiceMode: "live" | "simulated" = twilioCreds() && process.env.TWILIO_VOICE_NUMBER ? "live" : "simulated";
export type SimOutcome = "no_answer" | "answered" | "short_ring";

/** The number the customer sees: the Blue Dart virtual number, never the rider's personal phone. */
const maskedNumber = () => process.env.TWILIO_VOICE_NUMBER ?? "+91 22 4000 0000 (virtual)";

/**
 * Places a masked call from the platform to the customer on the rider's behalf.
 * Live: Twilio voice call from the virtual number; the outcome arrives on /api/twilio/call-status.
 * Simulated: the outcome is chosen in the rider app and recorded as simulated.
 */
export async function placeMaskedCall(db: DB, o: { shipmentId: string; actor: string; simulatedOutcome?: SimOutcome; statusCallbackUrl?: string; at?: Date }) {
  const [row] = await db.select({ s: shipments, c: customers }).from(shipments).innerJoin(customers, eq(customers.id, shipments.customerId)).where(eq(shipments.id, o.shipmentId)).limit(1);
  if (!row) throw new Error("Shipment not found");
  const { s, c } = row;
  const id = newId("call");
  const at = o.at ?? new Date();
  let outcome = "initiated", ringSeconds = 0, talkSeconds = 0, providerId: string | null = null;
  const mode = voiceMode === "live" && o.statusCallbackUrl && !o.simulatedOutcome ? "live" : "simulated";

  if (mode === "live") {
    const to = testRecipient() ?? c.phone;
    const say = `Hello. Your Blue Dart delivery partner is at your address with shipment ${s.awb.split("").join(" ")}. Please come to the door.`;
    const r = await twilioPost("Calls.json", {
      To: to, From: process.env.TWILIO_VOICE_NUMBER!, Timeout: "30",
      Twiml: `<Response><Say voice="alice" language="en-IN">${xmlEscape(say)}</Say><Pause length="4"/></Response>`,
      StatusCallback: `${o.statusCallbackUrl}?callId=${id}`, StatusCallbackMethod: "POST",
    });
    if (!r.ok) throw new Error(`Call could not be placed: ${r.status}`);
    providerId = r.sid;
  } else {
    const sim = o.simulatedOutcome ?? "no_answer";
    if (sim === "no_answer") { outcome = "no_answer"; ringSeconds = 30; }
    else if (sim === "short_ring") { outcome = "no_answer"; ringSeconds = 6; }
    else { outcome = "answered"; ringSeconds = 8; talkSeconds = 42; }
  }
  await db.insert(callLogs).values({ id, shipmentId: s.id, riderId: s.riderId, maskedNumber: maskedNumber(), outcome, ringSeconds, talkSeconds, mode, providerId, createdAt: at });
  if (outcome !== "initiated") await logCall(db, id, o.actor);
  return { id, mode, outcome, ringSeconds, talkSeconds, maskedNumber: maskedNumber() };
}

export async function completeLiveCall(db: DB, callId: string, callStatus: string, durationSeconds: number) {
  const [call] = await db.select().from(callLogs).where(eq(callLogs.id, callId)).limit(1);
  if (!call || call.outcome !== "initiated") return null;
  const answered = callStatus === "completed" && durationSeconds > 0;
  const outcome = answered ? "answered" : callStatus === "busy" ? "busy" : callStatus === "failed" || callStatus === "canceled" ? "failed" : "no_answer";
  const ringSeconds = answered ? 0 : outcome === "no_answer" ? 30 : 0;
  await db.update(callLogs).set({ outcome, ringSeconds, talkSeconds: answered ? durationSeconds : 0 }).where(eq(callLogs.id, callId));
  await logCall(db, callId, "twilio:voice-webhook");
  return outcome;
}

async function logCall(db: DB, callId: string, actor: string) {
  const [c] = await db.select().from(callLogs).where(eq(callLogs.id, callId)).limit(1);
  await appendEvent(db, { eventType: "MASKED_CALL", shipmentId: c.shipmentId, actor, at: c.createdAt, data: { callId, riderId: c.riderId, maskedNumber: c.maskedNumber, outcome: c.outcome, ringSeconds: c.ringSeconds, talkSeconds: c.talkSeconds, mode: c.mode } });
}
