import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { submitAttempt } from "@/lib/services";
import { handleError } from "@/lib/api";
import { UNDELIVERED_REASONS } from "@/lib/risk";

const Body = z.object({
  shipmentId: z.string().min(1).max(40),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  locationSource: z.enum(["device", "simulated"]).default("simulated"),
  accuracyM: z.number().min(0).max(100_000).optional().nullable(),
  fixAt: z.number().int().positive().optional().nullable(),
  claimType: z.enum(["DELIVERED", "UNDELIVERED"]).default("DELIVERED"),
  undeliveredReason: z.enum(UNDELIVERED_REASONS).optional().nullable(),
  otp: z.string().regex(/^\d{0,6}$/).optional().nullable(),
  photoData: z.string().max(400_000).startsWith("data:image/").optional().nullable(),
  photoHash: z.string().regex(/^[a-f0-9]{64}$/).optional().nullable(),
  signatureData: z.string().max(200_000).startsWith("data:image/").optional().nullable(),
  signatureHash: z.string().regex(/^[a-f0-9]{64}$/).optional().nullable(),
}).refine((b) => b.claimType !== "UNDELIVERED" || !!b.undeliveredReason, { message: "An Undelivered status needs a reason code", path: ["undeliveredReason"] });

export async function POST(req: Request) {
  try {
    const s = await requireRole(["rider", "admin"]);
    const body = Body.parse(await req.json());
    const db = await getDb();
    const result = await submitAttempt(db, { ...body, accuracyM: body.accuracyM == null ? null : Math.round(body.accuracyM), actor: s.actor, actorLabel: `${s.name} (${s.role})` });
    return NextResponse.json(result);
  } catch (e) { return handleError(e); }
}
