import "server-only";
import { getDb } from "./db";
import { riders, users } from "./db/schema";

/**
 * Ledger and case records store a stable actor id (user:<clerk id>, rider:<id>, customer:whatsapp, ...).
 * This turns them into the names people recognise.
 */
export async function loadActorNames(): Promise<Record<string, string>> {
  const db = await getDb();
  const [u, r] = await Promise.all([db.select({ id: users.id, name: users.name, role: users.role }).from(users), db.select({ id: riders.id, name: riders.name }).from(riders)]);
  const map: Record<string, string> = {};
  for (const x of u) { map[`user:${x.id}`] = x.name; map[`clerk:${x.id}`] = x.name; }
  for (const x of r) map[`rider:${x.id}`] = `${x.name} (rider ${x.id})`;
  return map;
}

export { actorName } from "./actor-name";
