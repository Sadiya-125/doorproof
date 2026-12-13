import { and, count, desc, eq, sql } from "drizzle-orm";
import type { DB } from "./db";
import { callLogs, customers, deliveryAttempts, investigations, riders, shipments, verificationResults } from "./db/schema";
import { haversineM } from "./geo";
import { newId, istHour } from "./ids";
import { assessRisk, type CallEvidence, type ClaimType, type RiskResult } from "./risk";
import { appendEvent } from "./ledger";
import { sendMessage } from "./comm";

export interface AttemptInput {
  shipmentId: string;
  lat: number;
  lng: number;
  locationSource?: "device" | "simulated";
  claimType?: ClaimType;
  undeliveredReason?: string | null;
  proofType?: "photo" | "signature" | null;
  otp?: string | null;
  photoData?: string | null;
  photoHash?: string | null;
  actor: string;
  at?: Date;
  forceSimulatedComms?: boolean;
}

export async function submitAttempt(db: DB, input: AttemptInput) {
  const at = input.at ?? new Date();
  const [row] = await db.select({ s: shipments, c: customers }).from(shipments).innerJoin(customers, eq(customers.id, shipments.customerId)).where(eq(shipments.id, input.shipmentId)).limit(1);
  if (!row) throw new Error("Shipment not found");
  const { s, c } = row;
  if (s.status === "DELIVERED") throw new Error("Shipment is already verified as delivered");
  const claimType: ClaimType = input.claimType ?? "DELIVERED";
  const hasProof = !!(input.photoData || input.photoHash);
  const proofType = hasProof ? (input.proofType ?? "photo") : null;

  const distanceM = haversineM(input.lat, input.lng, c.lat, c.lng);
  const otpProvided = claimType === "DELIVERED" && !!input.otp && input.otp.trim().length > 0;
  const otpValid = otpProvided && input.otp!.trim() === s.otp;

  const [lastByRider] = await db.select({ createdAt: deliveryAttempts.createdAt }).from(deliveryAttempts).where(eq(deliveryAttempts.riderId, s.riderId)).orderBy(desc(deliveryAttempts.createdAt)).limit(1);
  const [{ reds }] = await db.select({ reds: count() }).from(verificationResults).innerJoin(deliveryAttempts, eq(deliveryAttempts.id, verificationResults.attemptId)).where(and(eq(deliveryAttempts.riderId, s.riderId), eq(verificationResults.decision, "RED")));
  const [{ prior }] = await db.select({ prior: count() }).from(deliveryAttempts).where(eq(deliveryAttempts.shipmentId, s.id));

  // Latest doorstep WhatsApp sent for this shipment by this rider in the last hour.
  const [lastCall] = await db.select().from(callLogs).where(and(eq(callLogs.shipmentId, s.id), eq(callLogs.riderId, s.riderId))).orderBy(desc(callLogs.createdAt)).limit(1);
  let call: CallEvidence | null = null;
  if (lastCall) {
    const secondsBefore = Math.max(0, Math.round((at.getTime() - new Date(lastCall.createdAt).getTime()) / 1000));
    if (secondsBefore <= 3600) call = { outcome: lastCall.outcome, secondsBefore, replySeconds: lastCall.talkSeconds };
  }

  const secondsSince = lastByRider ? Math.round((at.getTime() - new Date(lastByRider.createdAt).getTime()) / 1000) : null;
  const risk: RiskResult = assessRisk({
    claimType, distanceM, otpProvided, otpValid, proofType, call: claimType === "UNDELIVERED" ? call : null,
    submittedHour: istHour(at),
    secondsSinceRiderLastSubmission: secondsSince !== null && secondsSince >= 0 ? secondsSince : null,
    riderRecentRedCount: Number(reds), customerDisputes: c.disputes, priorAttemptsOnShipment: Number(prior),
  });

  const attemptId = newId("att");
  const photoRef = hasProof ? `sha256:${input.photoHash ?? "unhashed"}` : null;
  await db.insert(deliveryAttempts).values({ id: attemptId, shipmentId: s.id, riderId: s.riderId, lat: input.lat, lng: input.lng, locationSource: input.locationSource ?? "simulated", distanceM, otpProvided, otpValid, photoRef, photoData: input.photoData ?? null, claimedStatus: claimType, undeliveredReason: claimType === "UNDELIVERED" ? input.undeliveredReason ?? null : null, proofType, callId: claimType === "UNDELIVERED" && call ? lastCall!.id : null, createdAt: at });

  const verificationId = newId("ver");
  await db.insert(verificationResults).values({ id: verificationId, attemptId, shipmentId: s.id, riskScore: risk.score, decision: risk.decision, checks: risk.checks, reasons: risk.reasons, nextAction: risk.nextAction, customerConfirmation: risk.decision === "AMBER" ? "PENDING" : "NOT_REQUIRED", createdAt: at });

  const statusBefore = s.status;
  let statusAfter = s.status;
  let verificationState = s.verificationState;
  let investigationId: string | null = null;

  if (risk.decision === "GREEN") {
    statusAfter = claimType;
    verificationState = "VERIFIED";
    if (claimType === "UNDELIVERED") await sendMessage(db, { shipmentId: s.id, channel: "whatsapp", to: c.phone, at, forceSimulated: input.forceSimulatedComms, body: `Blue Dart: We tried to deliver ${s.awb} today but could not reach you (${input.undeliveredReason ?? "not available"}). We will attempt again on the next working day.` });
  } else if (risk.decision === "AMBER") {
    verificationState = "AWAITING_CONFIRMATION";
    await sendMessage(db, { shipmentId: s.id, channel: "whatsapp", to: c.phone, at, forceSimulated: input.forceSimulatedComms, body: customerPrompt(s.awb, claimType) });
  } else {
    verificationState = "HELD_FOR_INVESTIGATION";
    investigationId = newId("inv");
    await db.insert(investigations).values({ id: investigationId, shipmentId: s.id, attemptId, verificationId, status: "OPEN", riskScore: risk.score, createdAt: at, updatedAt: at });
  }
  await db.update(shipments).set({ status: statusAfter, verificationState, updatedAt: at }).where(eq(shipments.id, s.id));

  const ev = await appendEvent(db, {
    eventType: "DELIVERY_ATTEMPT", shipmentId: s.id, actor: input.actor, at,
    data: {
      attemptId, riderId: s.riderId,
      claimType, undeliveredReason: claimType === "UNDELIVERED" ? input.undeliveredReason ?? null : null,
      location: { lat: input.lat, lng: input.lng, source: input.locationSource ?? "simulated" },
      distanceM, otpResult: claimType === "UNDELIVERED" ? "NOT_APPLICABLE" : otpValid ? "VERIFIED" : otpProvided ? "MISMATCH" : "MISSING",
      proofType, call: claimType === "UNDELIVERED" ? call : null,
      photoRef, riskScore: risk.score, decision: risk.decision,
      explanation: risk.reasons.join("; "),
      statusBefore, statusAfter, investigationId,
    },
  });
  await db.update(deliveryAttempts).set({ eventHash: ev.hash }).where(eq(deliveryAttempts.id, attemptId));

  return { attemptId, verificationId, investigationId, claimType, call, distanceM, otpProvided, otpValid, statusBefore, statusAfter, verificationState, risk, event: ev };
}

export function customerPrompt(awb: string, claimType: ClaimType) {
  return claimType === "DELIVERED"
    ? `Blue Dart: Our rider reports shipment ${awb} was delivered to you. Did you receive it? Reply YES or NO.`
    : `Blue Dart: Our rider reports nobody was available to receive shipment ${awb}. Is that correct? Reply YES if you were away, NO if you were available.`;
}

export type SupervisorAction = "approve" | "reject" | "reverify";

export async function actOnInvestigation(db: DB, id: string, action: SupervisorAction, note: string, actor: string) {
  const [inv] = await db.select().from(investigations).where(eq(investigations.id, id)).limit(1);
  if (!inv) throw new Error("Investigation not found");
  if (inv.status === "APPROVED" || inv.status === "REJECTED") throw new Error("Investigation already closed");
  const [s] = await db.select().from(shipments).where(eq(shipments.id, inv.shipmentId)).limit(1);
  const [r] = await db.select().from(riders).where(eq(riders.id, s.riderId)).limit(1);
  const [att] = await db.select({ claimedStatus: deliveryAttempts.claimedStatus }).from(deliveryAttempts).where(eq(deliveryAttempts.id, inv.attemptId)).limit(1);
  const claimed = att?.claimedStatus ?? "DELIVERED";
  const now = new Date();
  const statusBefore = s.status;
  let status = s.status, vstate = s.verificationState, invStatus = inv.status;
  if (action === "approve") { status = claimed; vstate = "VERIFIED"; invStatus = "APPROVED"; }
  if (action === "reject") { vstate = "CLAIM_REJECTED"; invStatus = "REJECTED"; }
  if (action === "reverify") { vstate = "REVERIFY_REQUIRED"; invStatus = "REVERIFY_REQUESTED"; }
  await db.update(investigations).set({ status: invStatus, resolution: note || null, resolvedBy: actor, updatedAt: now }).where(eq(investigations.id, id));
  await db.update(shipments).set({ status, verificationState: vstate, updatedAt: now }).where(eq(shipments.id, s.id));
  if (action === "reverify") await sendMessage(db, { shipmentId: s.id, channel: "whatsapp", to: r.phone, body: `Blue Dart rider notice: Re-verification required for ${s.awb}. Return to the customer address and capture fresh proof at the doorstep.` });
  if (action === "reject") await sendMessage(db, { shipmentId: s.id, channel: "whatsapp", to: r.phone, body: `Blue Dart rider notice: Your ${claimed === "DELIVERED" ? "Delivered" : "Undelivered"} status for ${s.awb} was rejected after investigation. Shipment remains out for delivery.` });
  await appendEvent(db, { eventType: `SUPERVISOR_${action.toUpperCase()}`, shipmentId: s.id, actor, at: now, data: { investigationId: id, attemptId: inv.attemptId, note: note || null, statusBefore, statusAfter: status, verificationState: vstate } });
  return { status, verificationState: vstate, investigationStatus: invStatus };
}

export async function recordCustomerResponse(db: DB, verificationId: string, response: "CONFIRMED" | "DENIED", actor: string) {
  const [v] = await db.select().from(verificationResults).where(eq(verificationResults.id, verificationId)).limit(1);
  if (!v) throw new Error("Verification not found");
  if (v.customerConfirmation !== "PENDING") throw new Error("No pending confirmation");
  const [s] = await db.select().from(shipments).where(eq(shipments.id, v.shipmentId)).limit(1);
  const [att] = await db.select({ claimedStatus: deliveryAttempts.claimedStatus }).from(deliveryAttempts).where(eq(deliveryAttempts.id, v.attemptId)).limit(1);
  const claimed = att?.claimedStatus ?? "DELIVERED";
  const now = new Date();
  await db.update(verificationResults).set({ customerConfirmation: response }).where(eq(verificationResults.id, verificationId));
  let status = s.status, vstate = s.verificationState, investigationId: string | null = null;
  if (response === "CONFIRMED") { status = claimed; vstate = "VERIFIED"; }
  else {
    vstate = "HELD_FOR_INVESTIGATION";
    investigationId = newId("inv");
    await db.insert(investigations).values({ id: investigationId, shipmentId: s.id, attemptId: v.attemptId, verificationId, status: "OPEN", riskScore: Math.max(v.riskScore, 70), resolution: claimed === "DELIVERED" ? "Customer denied receipt via WhatsApp" : "Customer says they were available: Undelivered claim disputed via WhatsApp", createdAt: now, updatedAt: now });
    await db.update(customers).set({ disputes: sql`${customers.disputes} + 1` }).where(eq(customers.id, s.customerId));
  }
  await db.update(shipments).set({ status, verificationState: vstate, updatedAt: now }).where(eq(shipments.id, s.id));
  await appendEvent(db, { eventType: `CUSTOMER_${response}`, shipmentId: s.id, actor, at: now, data: { verificationId, channel: "whatsapp", statusBefore: s.status, statusAfter: status, investigationId } });
  return { status, verificationState: vstate };
}
