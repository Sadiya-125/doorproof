import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { canOpen, homeFor, type Role } from "./roles";

export type { Role } from "./roles";
export const clerkEnabled = !!(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY);

/** A signed-in person. role is null until they choose one; nobody is given a role by default. */
export interface Account {
  id: string; name: string; email: string | null; actor: string; mode: "clerk" | "local";
  role: Role | null;
  /** Asked to be an administrator and is waiting for one to approve. */
  adminRequested: boolean;
  /** Listed in ADMIN_USER_IDS: may become an administrator without approval. */
  owner: boolean;
}
export interface Session { role: Role; name: string; email: string | null; actor: string; mode: "clerk" | "local"; /** May change the database through the assistant. */ dbWrite: boolean }

export const isRole = (x: unknown): x is Role => x === "admin" || x === "supervisor" || x === "rider";
export const isOwner = (id: string) => (process.env.ADMIN_USER_IDS ?? "").split(",").map((x) => x.trim()).filter(Boolean).includes(id);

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

/** The signed-in account, with or without a role. Read once per request. */
export const getAccount = cache(async (): Promise<Account | null> => {
  if (clerkEnabled) {
    const { currentUser } = await import("@clerk/nextjs/server");
    const u = await currentUser();
    if (!u) return null;
    // publicMetadata can only be written from the server, so a browser cannot give itself a role.
    const role = isRole(u.publicMetadata?.role) ? u.publicMetadata.role : null;
    const email = u.primaryEmailAddress?.emailAddress ?? null;
    const name = u.fullName || email || "Signed-in user";
    // Every account with a role is kept in the users table, so ledger entries resolve to a real person.
    if (role) await recordUser(u.id, name, email, role).catch(() => undefined);
    return { id: u.id, name, email, actor: `user:${u.id}`, mode: "clerk", role, adminRequested: !role && u.publicMetadata?.requestedRole === "admin", owner: isOwner(u.id) };
  }
  // Local role mode: no sign-in, only a cookie. Labelled in the UI and never used when Clerk is configured.
  const c = (await cookies()).get("dp_role")?.value;
  const role = isRole(c) ? c : null;
  const name = role === "admin" ? "Operations Administrator" : role === "supervisor" ? "Hub Supervisor" : role === "rider" ? "Field Rider" : "Local visitor";
  return { id: "local", name, email: null, actor: `local:${role ?? "none"}`, mode: "local", role, adminRequested: false, owner: true };
});

export async function getSession(): Promise<Session | null> {
  const a = await getAccount();
  if (!a?.role) return null;
  return { role: a.role, name: a.name, email: a.email, actor: a.actor, mode: a.mode, dbWrite: a.role === "admin" && (a.mode === "clerk" || process.env.NODE_ENV !== "production") };
}

export class AuthError extends Error { constructor(public status: number, msg: string) { super(msg); } }

/** For API routes: refuses anyone without one of these roles. */
export async function requireRole(roles: Role[]): Promise<Session> {
  const s = await getSession();
  if (!s) throw (await getAccount()) ? new AuthError(403, "Choose your role before using DoorProof") : new AuthError(401, "Not signed in");
  if (!roles.includes(s.role)) throw new AuthError(403, `Role "${s.role}" cannot perform this action. Allowed: ${roles.join(", ")}`);
  return s;
}

/** For pages: call it before loading any data. Sends people to sign-in, to the role picker, or to the home page of their own role. */
export async function requirePage(path: string): Promise<Session> {
  const a = await getAccount();
  if (!a) redirect("/sign-in");
  if (!a.role) redirect("/welcome");
  if (!canOpen(a.role, path)) redirect(homeFor(a.role));
  return (await getSession())!;
}
