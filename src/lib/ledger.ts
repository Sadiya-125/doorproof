import { desc } from "drizzle-orm";
import type { DB } from "./db";
import { auditEvents } from "./db/schema";
import { computeHash, GENESIS } from "./chain";

/** Append a hash-chained event to TrustTrace. Retries on sequence collisions. */
export async function appendEvent(db: DB, e: { eventType: string; shipmentId: string | null; actor: string; data: Record<string, unknown>; at?: Date }) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const [last] = await db.select({ seq: auditEvents.seq, hash: auditEvents.hash }).from(auditEvents).orderBy(desc(auditEvents.seq)).limit(1);
    const seq = (last?.seq ?? 0) + 1;
    const prevHash = last?.hash ?? GENESIS;
    const at = e.at ?? new Date();
    const payload = { seq, type: e.eventType, shipmentId: e.shipmentId, actor: e.actor, timestamp: at.toISOString(), ...e.data };
    const hash = computeHash(prevHash, payload);
    try {
      await db.insert(auditEvents).values({ seq, eventType: e.eventType, shipmentId: e.shipmentId, actor: e.actor, payload, prevHash, hash, createdAt: at });
      return { seq, hash, prevHash };
    } catch (err) {
      if (attempt === 4) throw err;
    }
  }
  throw new Error("unreachable");
}
