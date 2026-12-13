import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { auditEvents } from "@/lib/db/schema";
import { requireRole } from "@/lib/auth";
import { verifyChain } from "@/lib/chain";
import { handleError } from "@/lib/api";

export async function GET() {
  try {
    await requireRole(["supervisor", "admin"]);
    const db = await getDb();
    const rows = await db.select().from(auditEvents).orderBy(asc(auditEvents.seq));
    return NextResponse.json({ ...verifyChain(rows), verifiedAt: new Date().toISOString() });
  } catch (e) { return handleError(e); }
}
