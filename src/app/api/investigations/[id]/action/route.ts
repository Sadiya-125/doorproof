import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { actOnInvestigation } from "@/lib/services";
import { handleError } from "@/lib/api";

const Body = z.object({ action: z.enum(["approve", "reject", "reverify"]), note: z.string().max(500).default("") });

export async function POST(req: Request, ctx: RouteContext<"/api/investigations/[id]/action">) {
  try {
    const s = await requireRole(["supervisor", "admin"]);
    const { id } = await ctx.params;
    const body = Body.parse(await req.json());
    const db = await getDb();
    return NextResponse.json(await actOnInvestigation(db, id, body.action, body.note, s.actor));
  } catch (e) { return handleError(e); }
}
