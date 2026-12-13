import "server-only";
import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";
import { DDL } from "./ddl";

export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

export const dbMode: "neon" | "embedded" = process.env.DATABASE_URL ? "neon" : "embedded";

const g = globalThis as unknown as { __doorproofDb?: Promise<DB> };

async function create(): Promise<DB> {
  let db: DB;
  if (process.env.DATABASE_URL) {
    const { neon } = await import("@neondatabase/serverless");
    const { drizzle } = await import("drizzle-orm/neon-http");
    db = drizzle(neon(process.env.DATABASE_URL), { schema }) as unknown as DB;
  } else {
    // Fallback: embedded in-memory Postgres (PGlite). Clearly labelled in the UI.
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    db = drizzle(new PGlite(), { schema }) as unknown as DB;
  }
  // Skip the idempotent DDL when the latest schema is already in place (saves round trips on Neon cold starts).
  const probe = await db.execute(sql.raw(`select to_regclass('public.call_logs') is not null as ready`));
  const rows = (probe as unknown as { rows?: { ready: boolean }[] }).rows ?? (probe as unknown as { ready: boolean }[]);
  if (!rows[0]?.ready) for (const stmt of DDL) await db.execute(sql.raw(stmt));
  const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(schema.shipments));
  if (Number(n) === 0) {
    const { seed } = await import("./seed");
    try {
      await seed(db);
    } catch (e) {
      // Another serverless instance seeded at the same moment (seed IDs are deterministic, so ours collides). Use theirs.
      if (!/duplicate key|unique constraint/i.test(String((e as { cause?: unknown }).cause ?? e))) throw e;
    }
  }
  return db;
}

export function getDb(): Promise<DB> {
  if (!g.__doorproofDb) {
    g.__doorproofDb = create().catch((e) => {
      g.__doorproofDb = undefined;
      throw e;
    });
  }
  return g.__doorproofDb;
}

export async function resetDb(): Promise<void> {
  const db = await getDb();
  await db.execute(sql.raw(`TRUNCATE call_logs, communication_logs, audit_events, investigations, verification_results, delivery_attempts, shipments, customers, riders, users RESTART IDENTITY CASCADE`));
  const { seed } = await import("./seed");
  await seed(db);
}

export { schema };
