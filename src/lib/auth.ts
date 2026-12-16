import "server-only";
import { cookies } from "next/headers";

export type Role = "admin" | "supervisor" | "rider";
export const clerkEnabled = !!(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY);
export interface Session { role: Role; name: string; email: string | null; actor: string; mode: "clerk" | "local"; /** May change the database through the assistant. */ dbWrite: boolean }

// Accounts already written to the users table by this server instance.
const recorded = new Set<string>();
async function recordUser(id: string, name: string, email: string | null, role: Role) {
  const key = `${id}|${name}|${role}`;
  if (recorded.has(key)) return;
  const { getDb } = await import("./db");
  const { users } = await import("./db/schema");
  const db = await getDb();
  await db.insert(users).values({ id, name, email: email ?? "", role }).onConflictDoUpdate({ target: users.id, set: { name, email: email ?? "", role } });
  recorded.add(key);
}

export async function getSession(): Promise<Session | null> {
  if (clerkEnabled) {
    const { currentUser } = await import("@clerk/nextjs/server");
    const u = await currentUser();
    if (!u) return null;
    const assigned = u.publicMetadata?.role as string | undefined;
    const role: Role = assigned === "rider" || assigned === "supervisor" ? assigned : "admin";
    // New accounts default to admin for the demo, so database changes need more: an explicitly assigned admin role or a listed account.
    const listed = (process.env.ASSISTANT_DB_ADMINS ?? "").split(",").map((x) => x.trim()).includes(u.id);
    const dbWrite = role === "admin" && (assigned === "admin" || listed);
    const email = u.primaryEmailAddress?.emailAddress ?? null;
    const name = u.fullName || email || "Signed-in user";
    // Every signed-in account is kept in the users table, so ledger entries resolve to a real person.
    await recordUser(u.id, name, email, role).catch(() => undefined);
    return { role, name, email, actor: `user:${u.id}`, mode: "clerk", dbWrite };
  }
  const jar = await cookies();
  const c = jar.get("dp_role")?.value;
  const role: Role = c === "rider" || c === "supervisor" ? c : "admin";
  const name = role === "admin" ? "Operations Administrator" : role === "supervisor" ? "Hub Supervisor" : "Field Rider";
  return { role, name, email: null, actor: `local:${role}`, mode: "local", dbWrite: role === "admin" && process.env.NODE_ENV !== "production" };
}

export class AuthError extends Error { constructor(public status: number, msg: string) { super(msg); } }

export async function requireRole(roles: Role[]): Promise<Session> {
  const s = await getSession();
  if (!s) throw new AuthError(401, "Not signed in");
  if (!roles.includes(s.role)) throw new AuthError(403, `Role "${s.role}" cannot perform this action. Allowed: ${roles.join(", ")}`);
  return s;
}
