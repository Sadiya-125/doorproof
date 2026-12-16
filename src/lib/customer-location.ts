import { and, desc, eq, gte, isNotNull } from "drizzle-orm";
import { signToken, tokensEnabled } from "./assistant/token";
import { requestOrigin, sendMessage, twilioMode } from "./comm";
import type { DB } from "./db";
import { customerLocations, customers, shipments } from "./db/schema";
import { offsetM } from "./geo";
import { appendEvent } from "./ledger";
import { CUSTOMER_LOCATION_MAX_ACCURACY_M, CUSTOMER_LOCATION_MAX_AGE_SEC } from "./risk";

export type LocationSource = "device" | "whatsapp" | "simulated";
export interface SharedLocation { lat: number; lng: number; accuracyM: number | null; source: LocationSource; sharedAt: Date; ageSec: number; /** Why it cannot be used for the geofence, if it cannot. */ problem: "old" | "coarse" | null }

/** How long a share link works. */
export const SHARE_LINK_SECONDS = 2 * 3600;
const shareLink = (shipmentId: string, origin: string | null) => (origin && tokensEnabled() ? `${origin}/share/${signToken("share", { shipmentId }, SHARE_LINK_SECONDS)}` : null);

async function openShipment(db: DB, shipmentId: string) {
  const [row] = await db.select({ s: shipments, c: customers }).from(shipments).innerJoin(customers, eq(customers.id, shipments.customerId)).where(eq(shipments.id, shipmentId)).limit(1);
  if (!row) throw new Error("Shipment not found");
  if (row.s.status !== "OUT_FOR_DELIVERY") throw new Error("This shipment is no longer out for delivery");
  return row;
}

/** Latest position the customer shared for this shipment, or null if there is none. */
export async function sharedLocation(db: DB, shipmentId: string, at = new Date()): Promise<SharedLocation | null> {
  const [r] = await db.select().from(customerLocations).where(eq(customerLocations.shipmentId, shipmentId)).limit(1);
  if (!r?.sharedAt || r.lat === null || r.lng === null) return null;
  const sharedAt = new Date(r.sharedAt), ageSec = Math.max(0, Math.round((at.getTime() - sharedAt.getTime()) / 1000));
  return { lat: r.lat, lng: r.lng, accuracyM: r.accuracyM, source: r.source as LocationSource, sharedAt, ageSec, problem: ageSec > CUSTOMER_LOCATION_MAX_AGE_SEC ? "old" : r.accuracyM !== null && r.accuracyM > CUSTOMER_LOCATION_MAX_ACCURACY_M ? "coarse" : null };
}

/**
 * The shared position, if it may stand in for the address. A simulated customer position only counts for a
 * rider who is simulated too, so a real GPS fix can never be cleared by a made-up customer location.
 */
export async function usableLocation(db: DB, shipmentId: string, riderSource: "device" | "simulated", at?: Date) {
  const l = await sharedLocation(db, shipmentId, at);
  return l && !l.problem && (l.source !== "simulated" || riderSource === "simulated") ? l : null;
}

/** Asks the customer on WhatsApp to share where they are. The link reaches only their phone, so staff logs keep it out. */
export async function requestLocation(db: DB, o: { shipmentId: string; actor: string; localOrigin?: string }) {
  const { s, c } = await openShipment(db, o.shipmentId);
  const at = new Date();
  const link = shareLink(s.id, (await requestOrigin()) ?? (twilioMode === "simulated" ? o.localOrigin ?? null : null));
  const intro = `Blue Dart: Your delivery partner is on the way with shipment ${s.awb}. Not at your delivery address?`;
  const pin = "send your current location in this chat (attach, Location)";
  const text = (l: string | null) => (l ? `${intro} Share where you are and they will come to you: ${l} Or ${pin}.` : `${intro} To be met where you are, ${pin}.`);
  const sent = await sendMessage(db, { shipmentId: s.id, channel: "whatsapp", to: c.phone, at, body: text(link), logBody: text(link ? "[private link]" : null) });
  await db.insert(customerLocations).values({ shipmentId: s.id, requestedAt: at }).onConflictDoUpdate({ target: customerLocations.shipmentId, set: { requestedAt: at } });
  await appendEvent(db, { eventType: "LOCATION_REQUESTED", shipmentId: s.id, actor: o.actor, at, data: { channel: "whatsapp", mode: sent.mode } });
  return { mode: sent.mode, status: sent.status, link };
}

/** Saves the customer's position. The ledger notes that a share began, never the coordinates or each live update. */
export async function saveLocation(db: DB, o: { shipmentId: string; lat: number; lng: number; accuracyM: number | null; source: LocationSource; actor: string }) {
  await openShipment(db, o.shipmentId);
  const before = await sharedLocation(db, o.shipmentId), sharedAt = new Date();
  const v = { lat: o.lat, lng: o.lng, accuracyM: o.accuracyM === null ? null : Math.round(o.accuracyM), source: o.source, sharedAt };
  await db.insert(customerLocations).values({ shipmentId: o.shipmentId, ...v }).onConflictDoUpdate({ target: customerLocations.shipmentId, set: v });
  if (!before || before.problem === "old" || before.source !== o.source) await appendEvent(db, { eventType: "CUSTOMER_LOCATION_SHARED", shipmentId: o.shipmentId, actor: o.actor, at: sharedAt, data: { source: o.source, accuracyM: v.accuracyM } });
}

/** Removes the position: the customer stopped sharing, or the delivery is final. */
export async function clearLocation(db: DB, shipmentId: string) {
  await db.update(customerLocations).set({ lat: null, lng: null, accuracyM: null, source: null, sharedAt: null }).where(eq(customerLocations.shipmentId, shipmentId));
}

/** For demonstrations: places a clearly labelled simulated customer about 2.4 km from the address. Never replaces a real share. */
export async function simulateLocation(db: DB, shipmentId: string, actor: string) {
  const { c } = await openShipment(db, shipmentId);
  const now = await sharedLocation(db, shipmentId);
  if (now && now.source !== "simulated" && now.problem !== "old") throw new Error("The customer is sharing a real location for this shipment");
  await saveLocation(db, { shipmentId, ...offsetM(c.lat, c.lng, 2400), accuracyM: null, source: "simulated", actor });
}

/** The shipment a WhatsApp location pin answers: the newest request from the last two hours, for this phone if given. */
export async function shipmentAwaitingPin(db: DB, phone?: string) {
  const [r] = await db.select({ id: shipments.id, awb: shipments.awb }).from(customerLocations)
    .innerJoin(shipments, eq(shipments.id, customerLocations.shipmentId)).innerJoin(customers, eq(customers.id, shipments.customerId))
    .where(and(isNotNull(customerLocations.requestedAt), gte(customerLocations.requestedAt, new Date(Date.now() - SHARE_LINK_SECONDS * 1000)), eq(shipments.status, "OUT_FOR_DELIVERY"), ...(phone ? [eq(customers.phone, phone)] : [])))
    .orderBy(desc(customerLocations.requestedAt)).limit(1);
  return r ?? null;
}
