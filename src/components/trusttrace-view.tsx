"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ShieldCheck, ShieldX, Loader2, Search, Link2 } from "lucide-react";
import { TamperTest } from "@/components/tamper-test";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DecisionBadge } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import type { ChainVerification } from "@/lib/chain";
import { fmtDist, fmtTime } from "@/lib/utils";
import { actorName } from "@/lib/actor-name";

interface Ev { seq: number; eventType: string; shipmentId: string | null; actor: string; payload: Record<string, unknown>; prevHash: string; hash: string; createdAt: string }

export function TrustTraceView({ events, initial, filter, isAdmin, names }: { events: Ev[]; initial: ChainVerification; filter: string; isAdmin: boolean; names: Record<string, string> }) {
  const router = useRouter();
  const [v, setV] = useState<ChainVerification & { verifiedAt?: string }>(initial);
  const [q, setQ] = useState(filter);
  const [sel, setSel] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const broken = new Set(v.problems.map((p) => p.seq));
  const shown = useMemo(() => { const t = q.trim().toLowerCase(); return [...events].reverse().filter((e) => !t || (e.shipmentId ?? "").toLowerCase().includes(t) || e.eventType.toLowerCase().includes(t)); }, [events, q]);
  const selected = events.find((e) => e.seq === sel) ?? shown[0];

  const verify = () => start(async () => {
    setErr(null);
    const r = await fetch("/api/trusttrace/verify"); const j = await r.json();
    if (!r.ok) { setErr(j.error); return; } setV(j);
  });
  // After an edit or a restore, re-hash the whole chain so the banner reflects the database as it is now.
  const refreshAfterEdit = async () => {
    const vr = await fetch("/api/trusttrace/verify"); const j = await vr.json();
    if (vr.ok) setV(j); else setErr(j.error ?? "Integrity check failed to run");
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <Card className={v.valid ? "border-emerald-200" : "border-red-300"}>
        <CardContent className={`flex flex-wrap items-center gap-4 p-5 ${v.valid ? "bg-emerald-50/50" : "bg-red-50/60"}`}>
          {v.valid ? <ShieldCheck className="size-10 text-emerald-600" /> : <ShieldX className="size-10 text-red-600" />}
          <div className="flex-1">
            <div className="font-display text-xl font-semibold">{v.valid ? "Chain intact" : "Tampering detected"}</div>
            <div className="text-sm text-slate-600">{v.valid ? `All ${v.checked} events re-hashed and every link matches.` : `${v.problems.length} problem(s). First broken record: #${v.firstBrokenSeq}. ${v.problems[0]?.issue ?? ""}`}</div>
            {v.verifiedAt ? <div className="text-xs text-slate-400">Last verified {fmtTime(v.verifiedAt)}</div> : null}
          </div>
          <Button onClick={verify} disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : <ShieldCheck />}Verify integrity now</Button>
        </CardContent>
      </Card>
      {err ? <p role="alert" className="text-sm text-red-700">{err}</p> : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="flex flex-col"><CardHeader><CardTitle>Evidence chain</CardTitle><CardDescription>{events.length} events, newest first</CardDescription></CardHeader>
          <CardContent className="flex min-h-0 flex-1 flex-col">
            <div className="relative mb-3"><Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-slate-400" /><Input aria-label="Filter events" className="pl-8" placeholder="Filter by shipment ID or event type" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            {/* The list fills the height of the inspector beside it and scrolls, instead of leaving a gap. */}
            <div className="relative h-[420px] lg:h-auto lg:min-h-[420px] lg:flex-1">
            <ol className="absolute inset-0 space-y-1.5 overflow-y-auto pr-1">
              {shown.map((e) => (
                <li key={e.seq}>
                  <button onClick={() => setSel(e.seq)} className={`w-full rounded-lg border p-2.5 text-left text-sm transition-colors ${selected?.seq === e.seq ? "border-slate-900 bg-slate-50" : "border-slate-100 hover:bg-slate-50"} ${broken.has(e.seq) ? "border-red-400 bg-red-50" : ""}`}>
                    <div className="flex items-center gap-2"><span className="font-mono text-xs text-slate-400">#{e.seq}</span><span className="font-medium">{e.eventType.replaceAll("_", " ")}</span>{typeof e.payload.decision === "string" ? <DecisionBadge d={e.payload.decision} /> : null}{broken.has(e.seq) ? <Badge tone="red">BROKEN</Badge> : null}<span className="ml-auto text-xs text-slate-500">{e.shipmentId}</span></div>
                    <div className="mt-0.5 flex items-center gap-1 font-mono text-[10px] text-slate-400"><Link2 className="size-3" />{e.prevHash.slice(0, 10)}… → {e.hash.slice(0, 10)}…</div>
                  </button>
                </li>
              ))}
              {shown.length === 0 ? <li className="py-6 text-center text-sm text-slate-500">No events match.</li> : null}
            </ol>
            </div>
          </CardContent></Card>

        <Card><CardHeader><CardTitle>Record inspector</CardTitle><CardDescription>{selected ? `Event #${selected.seq} · ${fmtTime(selected.createdAt)} · ${actorName(selected.actor, names)}` : "Select an event"}</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {selected ? <>
              {selected.shipmentId ? <Link href={`/shipments/${selected.shipmentId}`} className="text-sm font-medium text-blue-700 hover:underline">Open shipment {selected.shipmentId}</Link> : null}
              <dl className="grid grid-cols-2 gap-2 text-sm">
                {"riderId" in selected.payload ? <Field k="Rider" v={names[`rider:${selected.payload.riderId}`] ?? String(selected.payload.riderId)} /> : null}
                {"distanceM" in selected.payload ? <Field k="Distance from address" v={fmtDist(Number(selected.payload.distanceM))} /> : null}
                {(() => { const m = (selected.payload.geofence as { customerDistanceM?: number | null } | undefined)?.customerDistanceM ?? selected.payload.customerDistanceM; return typeof m === "number" ? <Field k="Distance from customer" v={fmtDist(m)} /> : null; })()}
                {"otpResult" in selected.payload ? <Field k="OTP result" v={String(selected.payload.otpResult)} /> : null}
                {"riskScore" in selected.payload ? <Field k="Risk score" v={String(selected.payload.riskScore)} /> : null}
                {"proofType" in selected.payload ? <Field k="Proof captured" v={String(selected.payload.proofType ?? "none").replace("+", " and ")} /> : null}
                {"statusAfter" in selected.payload ? <Field k="Status before → after" v={`${selected.payload.statusBefore} → ${selected.payload.statusAfter}`} /> : null}
              </dl>
              <pre className="max-h-64 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-200">{JSON.stringify(selected.payload, null, 2)}</pre>
              <div className="space-y-1 font-mono text-[11px]"><div className="break-all text-slate-500">prev_hash {selected.prevHash}</div><div className={`break-all ${broken.has(selected.seq) ? "text-red-600" : "text-emerald-700"}`}>hash {selected.hash}</div></div>
              {isAdmin ? <TamperTest key={selected.seq} ev={selected} onChanged={refreshAfterEdit} /> : null}
            </> : <p className="text-sm text-slate-500">No events yet.</p>}
          </CardContent></Card>
      </div>
    </div>
  );
}
function Field({ k, v }: { k: string; v: string }) { return <div className="rounded-lg bg-slate-50 p-2"><dt className="text-xs text-slate-500">{k}</dt><dd className="break-all font-medium">{v}</dd></div>; }
