import { NextResponse } from "next/server";
import { and, desc, eq, like } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { communicationLogs, customers, shipments } from "@/lib/db/schema";
import { requireRole } from "@/lib/auth";
import { explainTwilioStatus, sendMessage } from "@/lib/comm";
import { appendEvent } from "@/lib/ledger";
import { handleError } from "@/lib/api";
import { randomInt } from "node:crypto";

// Issues a fresh delivery OTP to the customer on WhatsApp (simulated without Twilio credentials).
export async function POST(_req: Request, ctx: RouteContext<"/api/otp/[id]">) {
  try {
    const s = await requireRole(["rider", "admin"]);
    const { id } = await ctx.params;
    const db = await getDb();
    const [row] = await db.select({ s: shipments, c: customers }).from(shipments).innerJoin(customers, eq(customers.id, shipments.customerId)).where(eq(shipments.id, id));
    if (!row) return NextResponse.json({ error: "Shipment not found" }, { status: 404 });
    const otp = String(randomInt(100000, 999999));
    await db.update(shipments).set({ otp, updatedAt: new Date() }).where(eq(shipments.id, id));
    const sent = await sendMessage(db, { shipmentId: id, channel: "whatsapp", to: row.c.phone, body: `Blue Dart: Your delivery OTP for shipment ${row.s.awb} is ${otp}. Share it with the delivery partner only when you have the parcel in hand.` });
    await appendEvent(db, { eventType: "OTP_ISSUED", shipmentId: id, actor: s.actor, data: { channel: "whatsapp", mode: sent.mode } });
    // The OTP is returned only in simulation mode so the flow can proceed without a phone.
    return NextResponse.json({ mode: sent.mode, status: sent.status, problem: explainTwilioStatus(sent.status), simulatedOtp: sent.mode === "simulated" ? otp : undefined });
  } catch (e) { return handleError(e); }
}

// Delivery status of the latest OTP message, as reported back by Twilio.
export async function GET(_req: Request, ctx: RouteContext<"/api/otp/[id]">) {
  try {
    await requireRole(["rider", "admin"]);
    const { id } = await ctx.params;
    const db = await getDb();
    const [m] = await db.select({ status: communicationLogs.status, mode: communicationLogs.mode }).from(communicationLogs)
      .where(and(eq(communicationLogs.shipmentId, id), like(communicationLogs.body, "%delivery OTP%"))).orderBy(desc(communicationLogs.createdAt)).limit(1);
    if (!m) return NextResponse.json({ error: "No OTP sent yet" }, { status: 404 });
    return NextResponse.json({ ...m, problem: explainTwilioStatus(m.status) });
  } catch (e) { return handleError(e); }
}
