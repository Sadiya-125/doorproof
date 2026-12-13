import { NextResponse } from "next/server";
import { resetDb } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { handleError } from "@/lib/api";
export async function POST() {
  try { await requireRole(["admin"]); await resetDb(); return NextResponse.json({ ok: true }); }
  catch (e) { return handleError(e); }
}
