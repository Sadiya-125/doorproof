"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ROLES, ROLE_INFO, type Role } from "@/lib/roles";


/** Local mode only: there is no sign-in, so the role can be switched freely. */
export function RoleSwitcher({ current }: { current: Role }) {
  const [pending, start] = useTransition();
  const set = (role: Role) => start(async () => { await fetch("/api/account/role", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role }) }); window.location.reload(); });
  return (
    <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Access role">
      {ROLES.map((r) => (
        <button key={r} role="radio" aria-checked={current === r} disabled={pending} onClick={() => set(r)}
          className={`rounded-lg border p-3 text-left text-sm transition-colors ${current === r ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 hover:bg-slate-50"}`}>
          <div className="font-medium">{ROLE_INFO[r].label}</div><div className={`text-xs ${current === r ? "text-slate-300" : "text-slate-500"}`}>{ROLE_INFO[r].summary}</div>
        </button>
      ))}
    </div>
  );
}

export function ResetDataset() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-3">
      <Button variant="outline" disabled={pending} onClick={() => start(async () => { const r = await fetch("/api/settings/reset", { method: "POST" }); setMsg(r.ok ? "Dataset reset." : (await r.json()).error); router.refresh(); })}>
        {pending ? <Loader2 className="animate-spin" /> : <RotateCcw />}Reset dataset
      </Button>
      {msg ? <span role="status" className="text-sm text-slate-600">{msg}</span> : null}
    </div>
  );
}
