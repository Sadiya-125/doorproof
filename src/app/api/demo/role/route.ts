import { NextResponse } from "next/server";
import { z } from "zod";
import { cookies } from "next/headers";
import { clerkEnabled } from "@/lib/auth";

export async function POST(req: Request) {
  if (clerkEnabled) return NextResponse.json({ error: "Role switching is disabled when Clerk authentication is configured" }, { status: 403 });
  const parsed = z.object({ role: z.enum(["admin", "supervisor", "rider"]) }).safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid role" }, { status: 400 });
  (await cookies()).set("dp_role", parsed.data.role, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 });
  return NextResponse.json({ ok: true });
}
