import "server-only";
import { AuthError, clerkEnabled, isOwner, isRole, type Account, type Role, type Session } from "./auth";
import { getDb } from "./db";
import { users } from "./db/schema";
import { appendEvent } from "./ledger";

export interface Member { id: string; name: string; email: string | null; role: Role | null; adminRequested: boolean; joinedAt: number }

const clerk = async () => (await import("@clerk/nextjs/server")).clerkClient();

/** Stores the role in Clerk (the source of truth), mirrors it to the users table and records the change in TrustTrace. */
async function assign(m: { id: string; name: string; email: string | null; from: Role | null }, role: Role, actor: string, how: string) {
  await (await clerk()).users.updateUserMetadata(m.id, { publicMetadata: { role, requestedRole: null } });
  const db = await getDb();
  await db.insert(users).values({ id: m.id, name: m.name, email: m.email ?? "", role }).onConflictDoUpdate({ target: users.id, set: { name: m.name, email: m.email ?? "", role } });
  await appendEvent(db, { eventType: "ROLE_ASSIGNED", shipmentId: null, actor, data: { userId: m.id, from: m.from, to: role, how } });
}

/** First-time choice. Rider and Supervisor start at once; Administrator waits for approval unless the account is listed as an owner. */
export async function chooseRole(a: Account, role: Role): Promise<"assigned" | "requested"> {
  if (a.role) throw new AuthError(409, "Your role is already set. An administrator can change it in Settings.");
  if (role === "admin" && !a.owner) {
    await (await clerk()).users.updateUserMetadata(a.id, { publicMetadata: { requestedRole: "admin" } });
    return "requested";
  }
  await assign({ id: a.id, name: a.name, email: a.email, from: null }, role, a.actor, role === "admin" ? "owner account" : "chosen at first sign-in");
  return "assigned";
}

export async function listTeam(): Promise<Member[]> {
  if (!clerkEnabled) return [];
  const { data } = await (await clerk()).users.getUserList({ limit: 100, orderBy: "-created_at" });
  return data.map((u) => {
    const role = isRole(u.publicMetadata?.role) ? u.publicMetadata.role : null;
    const email = u.primaryEmailAddress?.emailAddress ?? null;
    return { id: u.id, name: u.fullName || email || u.id, email, role, adminRequested: !role && u.publicMetadata?.requestedRole === "admin", joinedAt: u.createdAt };
  }).sort((a, b) => Number(b.adminRequested) - Number(a.adminRequested));
}

/** An administrator sets someone else's role, or declines their request (role null). */
export async function setMemberRole(s: Session, userId: string, role: Role | null) {
  if (s.actor === `user:${userId}`) throw new AuthError(409, "You cannot change your own role. Ask another administrator.");
  if (role !== "admin" && isOwner(userId)) throw new AuthError(409, "This is an owner account. Remove it from ADMIN_USER_IDS first.");
  const c = await clerk(), u = await c.users.getUser(userId);
  const from = isRole(u.publicMetadata?.role) ? u.publicMetadata.role : null;
  if (role === null) {
    if (from) throw new AuthError(409, "This person already has a role");
    await c.users.updateUserMetadata(userId, { publicMetadata: { requestedRole: null } });
    return;
  }
  const email = u.primaryEmailAddress?.emailAddress ?? null;
  await assign({ id: userId, name: u.fullName || email || userId, email, from }, role, s.actor, "set by an administrator");
}
