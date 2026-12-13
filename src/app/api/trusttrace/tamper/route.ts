import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { auditEvents } from "@/lib/db/schema";
import { requireRole } from "@/lib/auth";
import { handleError } from "@/lib/api";
import { computeHash } from "@/lib/chain";

const FORGED = ["decision", "riskScore", "statusAfter"];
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
      // Keys that did not exist before the edit are removed again (JSON cannot store "undefined").
      const absent = Array.isArray(p.__absent) ? (p.__absent as string[]) : [];
      delete p.__original; delete p.__absent;
      for (const k of FORGED) delete p[k];
      Object.assign(p, orig);
      for (const k of absent) delete p[k];
    } else {
      if (p.__original) return NextResponse.json({ error: "Already tampered" }, { status: 400 });
      p.__original = Object.fromEntries(FORGED.filter((k) => k in p).map((k) => [k, p[k]]));
      p.__absent = FORGED.filter((k) => !(k in p));
      p.decision = "GREEN"; p.riskScore = 4; p.statusAfter = "DELIVERED";
    }
    // What the integrity check will see: the hash stored when the record was written, against a fresh hash of what is there now.
    const recomputedHash = computeHash(row.prevHash, p);
    if (restore && recomputedHash !== row.hash) return NextResponse.json({ error: "Restore did not reproduce the original record" }, { status: 500 });
    await db.update(auditEvents).set({ payload: p }).where(eq(auditEvents.seq, seq));
    return NextResponse.json({ ok: true, tampered: !restore, storedHash: row.hash, recomputedHash });
  } catch (e) { return handleError(e); }
}
