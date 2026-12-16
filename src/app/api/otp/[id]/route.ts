import { NextResponse } from "next/server";
import { z } from "zod";
import { and, desc, eq, like } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { communicationLogs } from "@/lib/db/schema";
import { requireRole } from "@/lib/auth";
import { explainTwilioStatus } from "@/lib/comm";
import { GeofenceError, issueOtp } from "@/lib/services";
import { handleError } from "@/lib/api";

const Body = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  locationSource: z.enum(["device", "simulated"]),
  accuracyM: z.number().min(0).max(100_000).optional().nullable(),
  fixAt: z.number().int().positive().optional().nullable(),
});

// Geo-locked OTP: issued to the customer's WhatsApp only when the rider is near the address or the customer.
export async function POST(req: Request, ctx: RouteContext<"/api/otp/[id]">) {
  try {
    const s = await requireRole(["rider", "admin"]);
    const { id } = await ctx.params;
    const body = Body.parse(await req.json());
    const db = await getDb();
    const { otp, distanceM, matchedBy, sent } = await issueOtp(db, { shipmentId: id, ...body, accuracyM: body.accuracyM == null ? null : Math.round(body.accuracyM), actor: s.actor });
    // The code is returned only when WhatsApp is not connected, so the flow can still be completed.
    return NextResponse.json({ mode: sent.mode, status: sent.status, distanceM, matchedBy, problem: explainTwilioStatus(sent.status), simulatedOtp: sent.mode === "simulated" ? otp : undefined });
  } catch (e) {
    if (e instanceof GeofenceError) return NextResponse.json({ error: e.message, geofence: true }, { status: 409 });
    return handleError(e);
  }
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
