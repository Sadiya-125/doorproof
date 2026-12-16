import { and, count, desc, eq, sql } from "drizzle-orm";
import type { DB } from "./db";
import { callLogs, customers, deliveryAttempts, investigations, riders, shipments, verificationResults } from "./db/schema";
import { haversineM } from "./geo";
import { newId, istHour } from "./ids";
import { clearLocation, usableLocation } from "./customer-location";
import { assessRisk, fmtMetres, GEOFENCE_M, GPS_MAX_AGE_SEC, matchGeofence, type CallEvidence, type ClaimType, type RiskResult } from "./risk";
import { randomInt } from "node:crypto";
import { appendEvent } from "./ledger";
import { requestOrigin, sendMessage } from "./comm";
import { confirmLink } from "./assistant/confirm-link";

export interface AttemptInput {
  shipmentId: string;
  lat: number;
  lng: number;
  locationSource?: "device" | "simulated";
  /** Reported accuracy radius of the device fix, in metres. */
  accuracyM?: number | null;
  /** When the device took the fix (epoch ms). */
  fixAt?: number | null;
  claimType?: ClaimType;
  undeliveredReason?: string | null;
  otp?: string | null;
  photoData?: string | null;
  photoHash?: string | null;
  signatureData?: string | null;
  signatureHash?: string | null;
  actor: string;
  /** Human-readable name of the signed-in account behind actor. */
  actorLabel?: string | null;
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
  const hasPhoto = !!(input.photoData || input.photoHash);
  const hasSignature = claimType === "DELIVERED" && !!(input.signatureData || input.signatureHash);
  const proofType = hasPhoto && hasSignature ? "photo+signature" : hasPhoto ? "photo" : hasSignature ? "signature" : null;
  const source = input.locationSource ?? "simulated";
  const fixAt = source === "device" && input.fixAt ? new Date(input.fixAt) : null;
  const gpsFixAgeSec = fixAt ? Math.max(0, Math.round((at.getTime() - fixAt.getTime()) / 1000)) : null;
  const [rider] = await db.select({ name: riders.name }).from(riders).where(eq(riders.id, s.riderId)).limit(1);

  const distanceM = haversineM(input.lat, input.lng, c.lat, c.lng);
  // The customer may be away from home: their own shared position is the second place this can happen.
  const spot = await usableLocation(db, s.id, source, at);
  const customerDistanceM = spot ? haversineM(input.lat, input.lng, spot.lat, spot.lng) : null;
  const fence = matchGeofence(distanceM, customerDistanceM);
  const otpProvided = claimType === "DELIVERED" && !!input.otp && input.otp.trim().length > 0;
  const otpValid = otpProvided && input.otp!.trim() === s.otp;
  const otpAgeSec = s.otpIssuedAt ? Math.round((at.getTime() - new Date(s.otpIssuedAt).getTime()) / 1000) : null;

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
    claimType, submittedBy: input.actorLabel ?? null, assignedRider: `${rider?.name ?? s.riderId} (${s.riderId})`,
    distanceM, customer: spot ? { distanceM: customerDistanceM!, source: spot.source, accuracyM: spot.accuracyM, ageSec: spot.ageSec } : null, locationSource: source, gpsAccuracyM: source === "device" ? input.accuracyM ?? null : null, gpsFixAgeSec,
    otpProvided, otpValid, otpAgeSec: otpAgeSec !== null && otpAgeSec >= 0 ? otpAgeSec : null,
    hasPhoto, hasSignature, undeliveredReason: claimType === "UNDELIVERED" ? input.undeliveredReason ?? null : null,
    call: claimType === "UNDELIVERED" ? call : null,
    submittedHour: istHour(at),
    secondsSinceRiderLastSubmission: secondsSince !== null && secondsSince >= 0 ? secondsSince : null,
    riderRecentRedCount: Number(reds), customerDisputes: c.disputes, priorAttemptsOnShipment: Number(prior),
  });

  const attemptId = newId("att");
  const photoRef = hasPhoto ? `sha256:${input.photoHash ?? "unhashed"}` : null;
  const signatureRef = hasSignature ? `sha256:${input.signatureHash ?? "unhashed"}` : null;
  await db.insert(deliveryAttempts).values({ id: attemptId, shipmentId: s.id, riderId: s.riderId, lat: input.lat, lng: input.lng, locationSource: source, gpsAccuracyM: source === "device" ? input.accuracyM ?? null : null, gpsFixAt: fixAt, distanceM, customerLat: spot?.lat ?? null, customerLng: spot?.lng ?? null, customerDistanceM, customerLocationSource: spot?.source ?? null, otpProvided, otpValid, photoRef, photoData: input.photoData ?? null, signatureRef, signatureData: hasSignature ? input.signatureData ?? null : null, submittedBy: input.actor, claimedStatus: claimType, undeliveredReason: claimType === "UNDELIVERED" ? input.undeliveredReason ?? null : null, proofType, callId: claimType === "UNDELIVERED" && call ? lastCall!.id : null, createdAt: at });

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
    const link = input.forceSimulatedComms ? null : confirmLink(verificationId, await requestOrigin());
    const prompt = customerPrompt(s.awb, claimType);
    // The link lets whoever holds it answer as the customer, so the staff-visible log keeps it out.
    await sendMessage(db, { shipmentId: s.id, channel: "whatsapp", to: c.phone, at, forceSimulated: input.forceSimulatedComms, body: link ? `${prompt} Prefer to speak? Answer by voice in English or Hindi: ${link}` : prompt, ...(link ? { logBody: `${prompt} Prefer to speak? Answer by voice in English or Hindi: [private link]` } : {}) });
  } else {
    verificationState = "HELD_FOR_INVESTIGATION";
    investigationId = newId("inv");
    await db.insert(investigations).values({ id: investigationId, shipmentId: s.id, attemptId, verificationId, status: "OPEN", riskScore: risk.score, createdAt: at, updatedAt: at });
  }
  // A used OTP cannot be replayed on a later attempt.
  await db.update(shipments).set({ status: statusAfter, verificationState, updatedAt: at, ...(otpProvided ? { otpIssuedAt: null } : {}) }).where(eq(shipments.id, s.id));
  if (statusAfter !== "OUT_FOR_DELIVERY") await clearLocation(db, s.id);

  const ev = await appendEvent(db, {
    eventType: "DELIVERY_ATTEMPT", shipmentId: s.id, actor: input.actor, at,
    data: {
      attemptId, riderId: s.riderId,
      claimType, undeliveredReason: claimType === "UNDELIVERED" ? input.undeliveredReason ?? null : null,
      location: { lat: input.lat, lng: input.lng, source, accuracyM: source === "device" ? input.accuracyM ?? null : null, fixAgeSec: gpsFixAgeSec },
      distanceM, geofence: { limitM: GEOFENCE_M, matchedBy: fence.by, customerDistanceM, customerLocationSource: spot?.source ?? null, customerLocationAgeSec: spot?.ageSec ?? null },
      otpResult: claimType === "UNDELIVERED" ? "NOT_APPLICABLE" : risk.checks.find((c) => c.key === "otp")?.status === "pass" ? "VERIFIED" : otpValid ? "EXPIRED_OR_NOT_GEOLOCKED" : otpProvided ? "MISMATCH" : "MISSING",
      proofType, call: claimType === "UNDELIVERED" ? call : null,
      photoRef, signatureRef, riskScore: risk.score, decision: risk.decision,
      explanation: risk.reasons.join("; "),
      statusBefore, statusAfter, investigationId,
    },
  });
  await db.update(deliveryAttempts).set({ eventHash: ev.hash }).where(eq(deliveryAttempts.id, attemptId));

  return { attemptId, verificationId, investigationId, claimType, call, distanceM, customerDistanceM, matchedBy: fence.by, otpProvided, otpValid, statusBefore, statusAfter, verificationState, risk, event: ev };
}

export class GeofenceError extends Error {}
const otpText = (awb: string, code: string) => `Blue Dart: Your delivery OTP for shipment ${awb} is ${code}. It is valid for 10 minutes. Share it with the delivery partner only when you have the parcel in hand.`;

/**
 * Geo-locked OTP: a code is generated and sent to the customer's WhatsApp only when the rider's
 * location is near the delivery address, or near the customer wherever they are. The fix must be fresh and precise enough to trust.
 */
export async function issueOtp(db: DB, o: { shipmentId: string; lat: number; lng: number; locationSource: "device" | "simulated"; accuracyM?: number | null; fixAt?: number | null; actor: string; at?: Date; forceSimulated?: boolean }) {
  const at = o.at ?? new Date();
  const [row] = await db.select({ s: shipments, c: customers }).from(shipments).innerJoin(customers, eq(customers.id, shipments.customerId)).where(eq(shipments.id, o.shipmentId)).limit(1);
  if (!row) throw new Error("Shipment not found");
  const { s, c } = row;
  if (s.status !== "OUT_FOR_DELIVERY") throw new Error("Shipment is not out for delivery");
  if (o.locationSource === "device") {
    const age = o.fixAt ? Math.round((at.getTime() - o.fixAt) / 1000) : null;
    if (age === null || age > GPS_MAX_AGE_SEC) throw new GeofenceError("The GPS fix is too old. Refresh your location and try again.");
    if (o.accuracyM == null || o.accuracyM > 500) throw new GeofenceError(`GPS accuracy is ±${o.accuracyM ?? "unknown"} m. Move to open sky and refresh your location.`);
  }
  const distanceM = haversineM(o.lat, o.lng, c.lat, c.lng);
  const spot = await usableLocation(db, s.id, o.locationSource, at);
  const customerDistanceM = spot ? haversineM(o.lat, o.lng, spot.lat, spot.lng) : null;
  const fence = matchGeofence(distanceM, customerDistanceM);
  if (!fence.by) throw new GeofenceError(`You are ${fmtMetres(distanceM)} from the address${customerDistanceM !== null ? ` and ${fmtMetres(customerDistanceM)} from the customer` : ""}. The OTP is sent only within ${GEOFENCE_M} m of the address or the customer.`);
  const otp = String(randomInt(100000, 999999));
  await db.update(shipments).set({ otp, otpIssuedAt: at, otpIssueDistanceM: distanceM, updatedAt: at }).where(eq(shipments.id, s.id));
  const sent = await sendMessage(db, { shipmentId: s.id, channel: "whatsapp", to: c.phone, at, forceSimulated: o.forceSimulated, body: otpText(s.awb, otp), logBody: otpText(s.awb, "••••••") });
  await appendEvent(db, { eventType: "OTP_ISSUED", shipmentId: s.id, actor: o.actor, at, data: { channel: "whatsapp", mode: sent.mode, distanceM, customerDistanceM, matchedBy: fence.by, location: { lat: o.lat, lng: o.lng, source: o.locationSource, accuracyM: o.accuracyM ?? null } } });
  return { otp, distanceM, matchedBy: fence.by, sent };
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
  if (status !== "OUT_FOR_DELIVERY") await clearLocation(db, s.id);
  if (action === "reverify") await sendMessage(db, { shipmentId: s.id, channel: "whatsapp", to: r.phone, body: `Blue Dart rider notice: Re-verification required for ${s.awb}. Return to the customer address and capture fresh proof at the doorstep.` });
  if (action === "reject") await sendMessage(db, { shipmentId: s.id, channel: "whatsapp", to: r.phone, body: `Blue Dart rider notice: Your ${claimed === "DELIVERED" ? "Delivered" : "Undelivered"} status for ${s.awb} was rejected after investigation. Shipment remains out for delivery.` });
  await appendEvent(db, { eventType: `SUPERVISOR_${action.toUpperCase()}`, shipmentId: s.id, actor, at: now, data: { investigationId: id, attemptId: inv.attemptId, note: note || null, statusBefore, statusAfter: status, verificationState: vstate } });
  return { status, verificationState: vstate, investigationStatus: invStatus };
}

export async function recordCustomerResponse(db: DB, verificationId: string, response: "CONFIRMED" | "DENIED", actor: string, channel: "whatsapp" | "staff" | "voice" | "link" = "whatsapp") {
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
    await db.insert(investigations).values({ id: investigationId, shipmentId: s.id, attemptId: v.attemptId, verificationId, status: "OPEN", riskScore: Math.max(v.riskScore, 70), resolution: `${claimed === "DELIVERED" ? "Customer denied receipt" : "Customer says they were available: Undelivered claim disputed"} ${{ whatsapp: "via WhatsApp", staff: "to staff", voice: "to the voice assistant", link: "through the confirmation link" }[channel]}`, createdAt: now, updatedAt: now });
    await db.update(customers).set({ disputes: sql`${customers.disputes} + 1` }).where(eq(customers.id, s.customerId));
  }
  await db.update(shipments).set({ status, verificationState: vstate, updatedAt: now }).where(eq(shipments.id, s.id));
  if (status !== "OUT_FOR_DELIVERY") await clearLocation(db, s.id);
  await appendEvent(db, { eventType: `CUSTOMER_${response}`, shipmentId: s.id, actor, at: now, data: { verificationId, channel, statusBefore: s.status, statusAfter: status, investigationId } });
  return { status, verificationState: vstate };
}
