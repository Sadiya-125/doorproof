import "server-only";
import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "./db";
import { loadActorNames } from "./actors";
import { customers, deliveryAttempts, investigations, riders, shipments, verificationResults, auditEvents, communicationLogs, callLogs } from "./db/schema";

export async function loadCore() {
  const db = await getDb();
  const [ship, rid, cust, att, ver, inv] = await Promise.all([
    db.select().from(shipments).orderBy(asc(shipments.id)),
    db.select().from(riders).orderBy(asc(riders.id)),
    db.select().from(customers),
    db.select({ id: deliveryAttempts.id, shipmentId: deliveryAttempts.shipmentId, riderId: deliveryAttempts.riderId, distanceM: deliveryAttempts.distanceM, customerDistanceM: deliveryAttempts.customerDistanceM, otpProvided: deliveryAttempts.otpProvided, otpValid: deliveryAttempts.otpValid, photoRef: deliveryAttempts.photoRef, claimedStatus: deliveryAttempts.claimedStatus, undeliveredReason: deliveryAttempts.undeliveredReason, proofType: deliveryAttempts.proofType, callId: deliveryAttempts.callId, lat: deliveryAttempts.lat, lng: deliveryAttempts.lng, createdAt: deliveryAttempts.createdAt }).from(deliveryAttempts).orderBy(desc(deliveryAttempts.createdAt)),
    db.select({ id: verificationResults.id, attemptId: verificationResults.attemptId, shipmentId: verificationResults.shipmentId, riskScore: verificationResults.riskScore, decision: verificationResults.decision, customerConfirmation: verificationResults.customerConfirmation, createdAt: verificationResults.createdAt, reasons: verificationResults.reasons, nextAction: verificationResults.nextAction }).from(verificationResults).orderBy(desc(verificationResults.createdAt)),
    db.select().from(investigations).orderBy(desc(investigations.createdAt)),
  ]);
  return { shipments: ship, riders: rid, customers: cust, attempts: att, verifications: ver, investigations: inv };
}

export type Core = Awaited<ReturnType<typeof loadCore>>;

export async function loadShipmentDetail(id: string) {
  const db = await getDb();
  const [s] = await db.select().from(shipments).where(eq(shipments.id, id));
  if (!s) return null;
  const [[c], [r], att, ver, inv, events, comms, calls, names] = await Promise.all([
    db.select().from(customers).where(eq(customers.id, s.customerId)),
    db.select().from(riders).where(eq(riders.id, s.riderId)),
    db.select().from(deliveryAttempts).where(eq(deliveryAttempts.shipmentId, id)).orderBy(desc(deliveryAttempts.createdAt)),
    db.select().from(verificationResults).where(eq(verificationResults.shipmentId, id)).orderBy(desc(verificationResults.createdAt)),
    db.select().from(investigations).where(eq(investigations.shipmentId, id)).orderBy(desc(investigations.createdAt)),
    db.select().from(auditEvents).where(eq(auditEvents.shipmentId, id)).orderBy(asc(auditEvents.seq)),
    db.select().from(communicationLogs).where(eq(communicationLogs.shipmentId, id)).orderBy(desc(communicationLogs.createdAt)),
    db.select().from(callLogs).where(eq(callLogs.shipmentId, id)).orderBy(desc(callLogs.createdAt)),
    loadActorNames(),
  ]);
  return { shipment: s, customer: c, rider: r, attempts: att, verifications: ver, investigations: inv, events, comms, calls, names };
}

export function tableRows(d: Core) {
  const cust = new Map(d.customers.map((c) => [c.id, c.name]));
  const rid = new Map(d.riders.map((r) => [r.id, r.name]));
  const lastV = new Map<string, { decision: string; riskScore: number }>();
  for (const v of d.verifications) if (!lastV.has(v.shipmentId)) lastV.set(v.shipmentId, v);
  return d.shipments.map((s) => ({ id: s.id, awb: s.awb, customer: cust.get(s.customerId) ?? "", rider: rid.get(s.riderId) ?? "", hub: s.hub, status: s.status, verificationState: s.verificationState, decision: lastV.get(s.id)?.decision ?? null, score: lastV.get(s.id)?.riskScore ?? null, description: s.description }));
}

export type ShipmentRow = ReturnType<typeof tableRows>[number];

export function activityByDay(verifications: { createdAt: Date; decision: string }[], now = Date.now()) {
  const fmtDay = (dt: Date) => new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", timeZone: "Asia/Kolkata" }).format(dt);
  const days: { day: string; GREEN: number; AMBER: number; RED: number }[] = [];
  for (let i = 6; i >= 0; i--) days.push({ day: fmtDay(new Date(now - i * 86400000)), GREEN: 0, AMBER: 0, RED: 0 });
  for (const v of verifications) {
    const row = days.find((x) => x.day === fmtDay(new Date(v.createdAt)));
    if (row && (v.decision === "GREEN" || v.decision === "AMBER" || v.decision === "RED")) row[v.decision]++;
  }
  return days;
}
