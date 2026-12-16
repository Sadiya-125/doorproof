import "server-only";
import { eq } from "drizzle-orm";
import { readToken } from "./assistant/token";
import { getDb } from "./db";
import { shipments } from "./db/schema";

/** The shipment behind a customer's share link. Null when the link is forged or has expired. */
export async function readShare(token: string) {
  const t = readToken<{ shipmentId: string; exp: number }>("share", token);
  if (!t) return null;
  const [s] = await (await getDb()).select({ id: shipments.id, awb: shipments.awb, item: shipments.description, status: shipments.status }).from(shipments).where(eq(shipments.id, t.shipmentId)).limit(1);
  return s ? { ...s, open: s.status === "OUT_FOR_DELIVERY" } : null;
}
