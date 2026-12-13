import { and, desc, eq, gte } from "drizzle-orm";
import type { DB } from "./db";
import { callLogs, customers, shipments } from "./db/schema";
import { newId } from "./ids";
import { appendEvent } from "./ledger";
import { sendMessage } from "./comm";

/** How long a customer has to answer a doorstep message before the rider may mark Undelivered. */
export const DOORSTEP_WAIT_SECONDS = 60;
/** A reply after this long no longer counts as an answer to the doorstep message. */
const REPLY_WINDOW_MS = 30 * 60000;

/**
 * Doorstep WhatsApp: before marking Undelivered, the rider's app messages the customer
 * "your delivery partner is at your door". Any reply means the customer was reachable.
 * Stored in call_logs (channel "WhatsApp") so every Undelivered status carries its contact attempt.
 */
export async function sendDoorstepPing(db: DB, o: { shipmentId: string; actor: string; at?: Date; historical?: boolean }) {
  const [row] = await db.select({ s: shipments, c: customers }).from(shipments).innerJoin(customers, eq(customers.id, shipments.customerId)).where(eq(shipments.id, o.shipmentId)).limit(1);
  if (!row) throw new Error("Shipment not found");
  const { s, c } = row;
  const at = o.at ?? new Date();
  const sent = await sendMessage(db, {
    shipmentId: s.id, channel: "whatsapp", to: c.phone, at, forceSimulated: o.historical,
    body: `Blue Dart: Your delivery partner is at your door now with shipment ${s.awb}. Reply to this message if you can collect it in the next few minutes.`,
  });
  const failed = /failed|undelivered/i.test(sent.status);
  const id = newId("call");
  await db.insert(callLogs).values({ id, shipmentId: s.id, riderId: s.riderId, maskedNumber: "WhatsApp", outcome: failed ? "failed" : "sent", ringSeconds: 0, talkSeconds: 0, mode: sent.mode, providerId: null, createdAt: at });
  await appendEvent(db, { eventType: "DOORSTEP_MESSAGE", shipmentId: s.id, actor: o.actor, at, data: { contactId: id, riderId: s.riderId, channel: "whatsapp", outcome: failed ? "failed" : "sent", mode: sent.mode } });
  return { id, mode: sent.mode, outcome: failed ? "failed" : "sent", status: sent.status, sentAt: at.toISOString() };
}

/** Latest doorstep message still waiting for a reply, optionally limited to one customer phone. */
export async function openDoorstepPing(db: DB, phone?: string) {
  const since = new Date(Date.now() - REPLY_WINDOW_MS);
  const q = db.select({ id: callLogs.id, shipmentId: callLogs.shipmentId, awb: shipments.awb, createdAt: callLogs.createdAt })
    .from(callLogs).innerJoin(shipments, eq(shipments.id, callLogs.shipmentId)).innerJoin(customers, eq(customers.id, shipments.customerId));
  const where = and(eq(callLogs.outcome, "sent"), gte(callLogs.createdAt, since), ...(phone ? [eq(customers.phone, phone)] : []));
  const [p] = await q.where(where).orderBy(desc(callLogs.createdAt)).limit(1);
  return p ?? null;
}

/** Records the customer's reply: they were reachable, so an Undelivered status is doubtful. */
export async function recordDoorstepReply(db: DB, contactId: string, actor: string) {
  const [c] = await db.select().from(callLogs).where(eq(callLogs.id, contactId)).limit(1);
  if (!c) return;
  const replySeconds = Math.max(1, Math.round((Date.now() - new Date(c.createdAt).getTime()) / 1000));
  await db.update(callLogs).set({ outcome: "replied", talkSeconds: replySeconds }).where(eq(callLogs.id, contactId));
  await appendEvent(db, { eventType: "DOORSTEP_REPLY", shipmentId: c.shipmentId, actor, data: { contactId, replySeconds } });
}
