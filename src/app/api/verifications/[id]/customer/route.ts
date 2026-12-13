import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { recordCustomerResponse } from "@/lib/services";
import { handleError } from "@/lib/api";

const Body = z.object({ response: z.enum(["CONFIRMED", "DENIED"]) });

// Records a customer's answer given outside WhatsApp (for example by phone), entered by a supervisor.
export async function POST(req: Request, ctx: RouteContext<"/api/verifications/[id]/customer">) {
  try {
    const s = await requireRole(["supervisor", "admin"]);
    const { id } = await ctx.params;
    const body = Body.parse(await req.json());
    const db = await getDb();
    return NextResponse.json(await recordCustomerResponse(db, id, body.response, `${s.actor} (recorded the customer's answer)`, "staff"));
  } catch (e) { return handleError(e); }
}
