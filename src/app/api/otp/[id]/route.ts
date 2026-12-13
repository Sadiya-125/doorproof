import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { customers, shipments } from "@/lib/db/schema";
import { requireRole } from "@/lib/auth";
import { sendMessage } from "@/lib/comm";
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
    return NextResponse.json({ mode: sent.mode, status: sent.status, simulatedOtp: sent.mode === "simulated" ? otp : undefined });
  } catch (e) { return handleError(e); }
}
