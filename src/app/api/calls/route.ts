import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { placeMaskedCall, voiceMode } from "@/lib/calls";
import { handleError } from "@/lib/api";
import { publicUrl } from "@/lib/twilio";

const Body = z.object({
  shipmentId: z.string().min(1).max(40),
  simulatedOutcome: z.enum(["no_answer", "answered", "short_ring"]).optional(),
});

export async function POST(req: Request) {
  try {
    const s = await requireRole(["rider", "admin"]);
    const body = Body.parse(await req.json());
    const db = await getDb();
    const callback = voiceMode === "live" ? publicUrl(req).replace(/\/api\/calls.*$/, "/api/twilio/call-status") : undefined;
    return NextResponse.json(await placeMaskedCall(db, { ...body, actor: s.actor, statusCallbackUrl: callback }));
  } catch (e) { return handleError(e); }
}
