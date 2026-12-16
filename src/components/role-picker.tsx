"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bike, Check, ClipboardCheck, Clock, Loader2, Minus, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ROLES, ROLE_INFO, type Role } from "@/lib/roles";

const ICON = { rider: Bike, supervisor: ClipboardCheck, admin: ShieldCheck } as const;

export function RolePicker({ adminNeedsApproval, requested }: { adminNeedsApproval: boolean; requested: boolean }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Role | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    if (!picked) return;
    setBusy(true); setErr(null);
    const r = await fetch("/api/account/role", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: picked }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { setErr((j.error as string | undefined) ?? "That did not save. Please try again."); setBusy(false); return; }
    if (j.state === "requested") { setPicked(null); setBusy(false); router.refresh(); return; }
    // A full load, so the navigation and the assistant start with the new role.
    window.location.assign(j.home as string);
  }

  const asking = picked === "admin" && adminNeedsApproval;
  return (
    <div>
      {requested ? (
        <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-white p-4 text-sm text-slate-700">
          <Clock className="size-5 shrink-0 text-amber-500" />
          <span className="min-w-0 flex-1 basis-64">An administrator can approve you in Settings. Start as a Rider or Supervisor in the meantime; they can still upgrade you later.</span>
          <Button variant="outline" size="sm" onClick={() => router.refresh()}>Check again</Button>
        </div>
      ) : null}
      <div role="radiogroup" aria-label="Your role" className="grid gap-4 md:grid-cols-3">
        {ROLES.map((id) => {
          const r = ROLE_INFO[id], Icon = ICON[id], on = picked === id, waiting = requested && id === "admin";
          return (
            <button key={id} type="button" role="radio" aria-checked={on} disabled={busy || waiting} onClick={() => setPicked(id)}
              className={cn("flex cursor-pointer flex-col rounded-2xl bg-white p-5 text-left shadow-lg outline-none ring-4 transition focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white disabled:cursor-default", on ? "ring-emerald-400" : "ring-transparent hover:ring-blue-300", waiting && "opacity-70")}>
              <span className="flex items-center justify-between">
                <span className={cn("grid size-11 place-items-center rounded-xl", on ? "bg-emerald-500 text-white" : "bg-blue-50 text-blue-700")}><Icon className="size-5" /></span>
                {waiting ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">Requested</span> : on ? <Check className="size-5 text-emerald-600" /> : null}
              </span>
              <span className="mt-4 font-display text-xl font-semibold text-slate-900">{r.label}</span>
              <span className="mt-1 text-sm text-slate-600">{r.summary}</span>
              <span className="mt-4 space-y-2 text-sm text-slate-700">
                {r.can.map((c) => <span key={c} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />{c}</span>)}
                {id !== "admin" || adminNeedsApproval ? <span className="flex gap-2 text-slate-500"><Minus className="mt-0.5 size-4 shrink-0" />{r.cannot}</span> : null}
              </span>
            </button>
          );
        })}
      </div>
      {err ? <p role="alert" className="mt-4 rounded-md bg-red-50 p-3 text-center text-sm text-red-700">{err}</p> : null}
      <div className="mt-6 flex justify-center">
        <Button size="lg" variant="green" className="min-w-60" disabled={!picked || busy} onClick={() => void save()}>
          {busy ? <Loader2 className="animate-spin" /> : null}{!picked ? "Choose a role" : asking ? "Request administrator access" : `Continue as ${ROLE_INFO[picked].label}`}
        </Button>
      </div>
    </div>
  );
}
