import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { auditEvents } from "@/lib/db/schema";
import { requireRole } from "@/lib/auth";
import { handleError } from "@/lib/api";
import { computeHash } from "@/lib/chain";

const Body = z.object({ seq: z.number().int().positive(), restore: z.boolean().default(false) });

/**
 * Integrity test (admin only): simulates an insider editing a stored record directly in the database,
 * bypassing the ledger, so the integrity check can be shown detecting it.
 */
export async function POST(req: Request) {
  try {
    await requireRole(["admin"]);
    const { seq, restore } = Body.parse(await req.json());
    const db = await getDb();
    const [row] = await db.select().from(auditEvents).where(eq(auditEvents.seq, seq));
    if (!row) return NextResponse.json({ error: "Event not found" }, { status: 404 });
    const p = { ...(row.payload as Record<string, unknown>) };
    if (restore) {
      const orig = p.__original as Record<string, unknown> | undefined;
      if (!orig) return NextResponse.json({ error: "Record is not tampered" }, { status: 400 });
      delete p.__original;
      Object.assign(p, orig);
      for (const k of Object.keys(orig)) if (orig[k] === undefined) delete p[k];
    } else {
      if (p.__original) return NextResponse.json({ error: "Already tampered" }, { status: 400 });
      p.__original = { decision: p.decision, riskScore: p.riskScore, statusAfter: p.statusAfter };
      p.decision = "GREEN"; p.riskScore = 4; p.statusAfter = "DELIVERED";
    }
    await db.update(auditEvents).set({ payload: p }).where(eq(auditEvents.seq, seq));
    // What the integrity check will see: the hash stored when the record was written, against a fresh hash of what is there now.
    return NextResponse.json({ ok: true, tampered: !restore, storedHash: row.hash, recomputedHash: computeHash(row.prevHash, p) });
  } catch (e) { return handleError(e); }
}
