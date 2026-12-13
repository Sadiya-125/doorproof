import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { sendDoorstepPing } from "@/lib/calls";
import { handleError } from "@/lib/api";
import { callLogs } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

const Body = z.object({ shipmentId: z.string().min(1).max(40) });

// Sends the doorstep WhatsApp ("your delivery partner is at your door") before an Undelivered status.
export async function POST(req: Request) {
  try {
    const s = await requireRole(["rider", "admin"]);
    const body = Body.parse(await req.json());
    const db = await getDb();
    return NextResponse.json(await sendDoorstepPing(db, { shipmentId: body.shipmentId, actor: s.actor }));
  } catch (e) { return handleError(e); }
}

// Current state of a doorstep message, so the rider app can show a customer reply as it arrives.
export async function GET(req: Request) {
  try {
    await requireRole(["rider", "admin"]);
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
    const db = await getDb();
    const [c] = await db.select({ outcome: callLogs.outcome, replySeconds: callLogs.talkSeconds }).from(callLogs).where(eq(callLogs.id, id));
    if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(c);
  } catch (e) { return handleError(e); }
}
