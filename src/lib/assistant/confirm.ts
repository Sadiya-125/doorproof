import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { customers, deliveryAttempts, shipments, verificationResults } from "../db/schema";
import { recordCustomerResponse } from "../services";
import { readToken } from "./token";

export interface PendingCheck { verificationId: string; state: string; awb: string; item: string; firstName: string; claim: string; question: string }

/** The pending check behind a customer link. Holds only what the customer needs to recognise their parcel. */
export async function loadCheck(token: string): Promise<PendingCheck | null> {
  const t = readToken<{ verificationId: string }>("customer", token);
  if (!t) return null;
  const db = await getDb();
  const [r] = await db.select({ state: verificationResults.customerConfirmation, awb: shipments.awb, item: shipments.description, name: customers.name, claim: deliveryAttempts.claimedStatus })
    .from(verificationResults).innerJoin(deliveryAttempts, eq(deliveryAttempts.id, verificationResults.attemptId)).innerJoin(shipments, eq(shipments.id, verificationResults.shipmentId)).innerJoin(customers, eq(customers.id, shipments.customerId))
    .where(eq(verificationResults.id, t.verificationId)).limit(1);
  if (!r) return null;
  return { verificationId: t.verificationId, state: r.state, awb: r.awb, item: r.item, firstName: r.name.split(" ")[0], claim: r.claim, question: r.claim === "DELIVERED" ? "Did you receive this parcel?" : "The rider says nobody was available to take it. Is that correct?" };
}

/** "yes" agrees with the rider's claim, "no" disputes it and opens a case. */
export async function answerCheck(token: string, answer: "yes" | "no", channel: "voice" | "link") {
  const p = await loadCheck(token);
  if (!p) throw new Error("This link is invalid or has expired");
  if (p.state !== "PENDING") throw new Error("This shipment has already been answered");
  await recordCustomerResponse(await getDb(), p.verificationId, answer === "yes" ? "CONFIRMED" : "DENIED", `customer:${channel}`, channel);
  return answer === "yes" ? "Recorded. The shipment status is now confirmed." : "Recorded. The status has been put on hold and a supervisor will look into it.";
}
