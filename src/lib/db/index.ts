import "server-only";
import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";
import { DDL } from "./ddl";

export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

export const dbMode: "neon" | "embedded" = process.env.DATABASE_URL ? "neon" : "embedded";

const SEED_VERSION = "2026-12-13.4";
// Signed-in accounts (users) survive a reseed; only the placeholder accounts from older datasets are removed.
const CLEAR_ALL = [
  `TRUNCATE customer_locations, call_logs, communication_logs, audit_events, investigations, verification_results, delivery_attempts, shipments, customers, riders RESTART IDENTITY CASCADE`,
  `DELETE FROM users WHERE email LIKE '%@doorproof.local'`,
];
async function clearAll(db: DB) { for (const q of CLEAR_ALL) await db.execute(sql.raw(q)); }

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
  const probe = await db.execute(sql.raw(`select exists(select 1 from information_schema.columns where table_name = 'delivery_attempts' and column_name = 'customer_location_source') as ready`));
  const rows = (probe as unknown as { rows?: { ready: boolean }[] }).rows ?? (probe as unknown as { ready: boolean }[]);
  if (!rows[0]?.ready) for (const stmt of DDL) await db.execute(sql.raw(stmt));
  // Dataset version: bump SEED_VERSION when the reference dataset changes, and every instance reseeds once.
  await db.execute(sql.raw(`CREATE TABLE IF NOT EXISTS app_meta (key text PRIMARY KEY, value text NOT NULL)`));
  const metaRes = await db.execute(sql.raw(`SELECT value FROM app_meta WHERE key = 'seed_version'`));
  const meta = ((metaRes as unknown as { rows?: { value: string }[] }).rows ?? (metaRes as unknown as { value: string }[]))[0]?.value;
  const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(schema.shipments));
  if (Number(n) === 0 || meta !== SEED_VERSION) {
    const { seed } = await import("./seed");
    try {
      if (Number(n) > 0) await clearAll(db);
      await seed(db);
      await db.execute(sql.raw(`INSERT INTO app_meta (key, value) VALUES ('seed_version', '${SEED_VERSION}') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`));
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
  await clearAll(db);
  const { seed } = await import("./seed");
  await seed(db);
}

export { schema };
