"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

const ROLES = [
  { id: "admin", label: "Administrator", desc: "Everything, including the integrity test and dataset reset" },
  { id: "supervisor", label: "Supervisor", desc: "Investigations, confirmations, TrustTrace" },
  { id: "rider", label: "Rider", desc: "Submit delivery attempts only" },
] as const;

export function RoleSwitcher({ current }: { current: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (role: string) => start(async () => { await fetch("/api/settings/role", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role }) }); router.refresh(); });
  return (
    <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Access role">
      {ROLES.map((r) => (
        <button key={r.id} role="radio" aria-checked={current === r.id} disabled={pending} onClick={() => set(r.id)}
          className={`rounded-lg border p-3 text-left text-sm transition-colors ${current === r.id ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 hover:bg-slate-50"}`}>
          <div className="font-medium">{r.label}</div><div className={`text-xs ${current === r.id ? "text-slate-300" : "text-slate-500"}`}>{r.desc}</div>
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
