import "server-only";
import { cookies } from "next/headers";

export type Role = "admin" | "supervisor" | "rider";
export const clerkEnabled = !!(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY);
export interface Session { role: Role; name: string; actor: string; mode: "clerk" | "local" }

export async function getSession(): Promise<Session | null> {
  if (clerkEnabled) {
    const { currentUser } = await import("@clerk/nextjs/server");
    const u = await currentUser();
    if (!u) return null;
    const meta = (u.publicMetadata?.role as string | undefined) ?? "admin";
    const role: Role = meta === "rider" || meta === "supervisor" ? meta : "admin";
    return { role, name: u.fullName ?? u.primaryEmailAddress?.emailAddress ?? "User", actor: `clerk:${u.id}`, mode: "clerk" };
  }
  const jar = await cookies();
  const c = jar.get("dp_role")?.value;
  const role: Role = c === "rider" || c === "supervisor" ? c : "admin";
  const name = role === "admin" ? "Operations Administrator" : role === "supervisor" ? "Hub Supervisor" : "Field Rider";
  return { role, name, actor: `local:${role}`, mode: "local" };
}

export class AuthError extends Error { constructor(public status: number, msg: string) { super(msg); } }

export async function requireRole(roles: Role[]): Promise<Session> {
  const s = await getSession();
  if (!s) throw new AuthError(401, "Not signed in");
  if (!roles.includes(s.role)) throw new AuthError(403, `Role "${s.role}" cannot perform this action. Allowed: ${roles.join(", ")}`);
  return s;
}
