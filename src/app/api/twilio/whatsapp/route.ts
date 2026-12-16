import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { customers, shipments, verificationResults } from "@/lib/db/schema";
import { recordCustomerResponse } from "@/lib/services";
import { openDoorstepPing, recordDoorstepReply } from "@/lib/calls";
import { saveLocation, shipmentAwaitingPin } from "@/lib/customer-location";
import { testRecipient, twiml, validTwilioSignature, xmlEscape } from "@/lib/twilio";

const YES = /^(y|yes|haan|ha|ok|received|1)\b/i;
const NO = /^(n|no|nahi|nope|not received|2)\b/i;

/**
 * Twilio WhatsApp inbound webhook. Set it as "When a message comes in" on the sender or sandbox.
 * Maps the reply to the customer's latest pending confirmation and applies it.
 */
export async function POST(req: Request) {
  const params = new URLSearchParams(await req.text());
  if (!validTwilioSignature(req, params)) return new Response("Invalid signature", { status: 403 });
  const from = (params.get("From") ?? "").replace(/^whatsapp:/, "");
  const text = (params.get("Body") ?? "").trim();
  const db = await getDb();

  // A real customer is matched by phone. The configured test number stands in for every synthetic customer.
  const byPhone = testRecipient() && from === testRecipient()
    ? undefined
    : eq(customers.phone, from);
  const who = `customer:whatsapp:${from.slice(0, 4)}****${from.slice(-2)}`;

  // A location pin: the customer is telling the rider where to meet them.
  const lat = Number(params.get("Latitude") ?? NaN), lng = Number(params.get("Longitude") ?? NaN);
  if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    const s = await shipmentAwaitingPin(db, byPhone ? from : undefined);
    if (!s) return twiml(`<Message>Blue Dart: We are not waiting for a location from you right now.</Message>`);
    await saveLocation(db, { shipmentId: s.id, lat, lng, accuracyM: null, source: "whatsapp", actor: who });
    return twiml(`<Message>${xmlEscape(`Blue Dart: Thank you. Your delivery partner can now bring shipment ${s.awb} to this location. If you move, send it again.`)}</Message>`);
  }

  const [pending] = await db.select({ id: verificationResults.id, awb: shipments.awb })
    .from(verificationResults)
    .innerJoin(shipments, eq(shipments.id, verificationResults.shipmentId))
    .innerJoin(customers, eq(customers.id, shipments.customerId))
    .where(byPhone ? and(eq(verificationResults.customerConfirmation, "PENDING"), byPhone) : eq(verificationResults.customerConfirmation, "PENDING"))
    .orderBy(desc(verificationResults.createdAt)).limit(1);

  // A reply to a doorstep message ("your rider is at your door") means the customer is reachable.
  const ping = await openDoorstepPing(db, byPhone ? from : undefined);
  const pendingAt = pending ? (await db.select({ at: verificationResults.createdAt }).from(verificationResults).where(eq(verificationResults.id, pending.id)))[0]?.at : null;
  if (ping && (!pendingAt || new Date(ping.createdAt) > new Date(pendingAt))) {
    await recordDoorstepReply(db, ping.id, who);
    return twiml(`<Message>${xmlEscape(`Blue Dart: Thank you. Your delivery partner is at your door with shipment ${ping.awb} and will wait for you.`)}</Message>`);
  }

  if (!pending) return twiml(`<Message>Blue Dart: There is no delivery waiting for your confirmation right now.</Message>`);
  const response = YES.test(text) ? "CONFIRMED" : NO.test(text) ? "DENIED" : null;
  if (!response) return twiml(`<Message>${xmlEscape(`Blue Dart: Please reply YES or NO for shipment ${pending.awb}.`)}</Message>`);

  await recordCustomerResponse(db, pending.id, response, who);
  const reply = response === "CONFIRMED"
    ? `Thank you. Shipment ${pending.awb} is confirmed.`
    : `Thank you for telling us. Shipment ${pending.awb} has been flagged and a supervisor will contact you shortly.`;
  return twiml(`<Message>${xmlEscape("Blue Dart: " + reply)}</Message>`);
}
