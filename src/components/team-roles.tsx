"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ROLES, ROLE_INFO, type Role } from "@/lib/roles";

export interface TeamMember { id: string; name: string; email: string | null; role: Role | null; adminRequested: boolean; self: boolean; owner: boolean }

/** Administrators approve requests and change roles here. Every change is recorded in TrustTrace. */
export function TeamRoles({ members }: { members: TeamMember[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function set(userId: string, role: Role | null) {
    setBusy(userId); setErr(null);
    const r = await fetch("/api/team", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId, role }) }).catch(() => null);
    if (!r?.ok) setErr(((r && (await r.json().catch(() => null))) as { error?: string } | null)?.error ?? "The role was not changed. Please try again.");
    setBusy(null); router.refresh();
  }
  return (
    <div>
      <ul className="divide-y divide-slate-100">
        {members.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div className="min-w-0 flex-1 basis-56">
              <div className="flex items-center gap-2 font-medium">{m.name}{m.self ? <Badge>You</Badge> : null}{m.adminRequested ? <Badge tone="amber">Wants administrator access</Badge> : null}</div>
              {m.email && m.email !== m.name ? <div className="truncate text-slate-500">{m.email}</div> : null}
            </div>
            <div className="flex items-center gap-2">
              {busy === m.id ? <Loader2 className="size-4 animate-spin text-slate-400" /> : null}
              {m.adminRequested ? <>
                <Button size="sm" variant="green" disabled={!!busy} onClick={() => void set(m.id, "admin")}>Approve</Button>
                <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void set(m.id, null)}>Decline</Button>
              </> : m.self || (m.owner && m.role) ? <span className="text-slate-600">{m.role ? ROLE_INFO[m.role].label : ""}</span> : (
                <select aria-label={`Role for ${m.name}`} value={m.role ?? ""} disabled={!!busy} onChange={(e) => void set(m.id, e.target.value as Role)} className="h-9 rounded-md border border-slate-200 bg-white px-2">
                  {m.role ? null : <option value="" disabled>Not chosen yet</option>}
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_INFO[r].label}</option>)}
                </select>
              )}
            </div>
          </li>
        ))}
      </ul>
      {err ? <p role="alert" className="mt-3 rounded-md bg-red-50 p-2 text-sm text-red-700">{err}</p> : null}
    </div>
  );
}
