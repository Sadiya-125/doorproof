"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ShieldCheck, ShieldX, Loader2, Search, FlaskConical, Undo2, Link2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DecisionBadge } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import type { ChainVerification } from "@/lib/chain";
import { fmtDist, fmtTime } from "@/lib/utils";

interface Ev { seq: number; eventType: string; shipmentId: string | null; actor: string; payload: Record<string, unknown>; prevHash: string; hash: string; createdAt: string }

export function TrustTraceView({ events, initial, filter, isAdmin }: { events: Ev[]; initial: ChainVerification; filter: string; isAdmin: boolean }) {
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
  const tamper = (seq: number, restore: boolean) => start(async () => {
    setErr(null);
    const r = await fetch("/api/trusttrace/tamper", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seq, restore }) });
    const j = await r.json(); if (!r.ok) { setErr(j.error); return; }
    const vr = await fetch("/api/trusttrace/verify"); setV(await vr.json()); router.refresh();
  });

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
        <Card><CardHeader><CardTitle>Evidence chain</CardTitle><CardDescription>{events.length} events, newest first</CardDescription></CardHeader>
          <CardContent>
            <div className="relative mb-3"><Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-slate-400" /><Input aria-label="Filter events" className="pl-8" placeholder="Filter by shipment ID or event type" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <ol className="max-h-[560px] space-y-1.5 overflow-y-auto pr-1">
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
          </CardContent></Card>

        <Card><CardHeader><CardTitle>Record inspector</CardTitle><CardDescription>{selected ? `Event #${selected.seq} · ${fmtTime(selected.createdAt)} · ${selected.actor}` : "Select an event"}</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {selected ? <>
              {selected.shipmentId ? <Link href={`/shipments/${selected.shipmentId}`} className="text-sm font-medium text-blue-700 hover:underline">Open shipment {selected.shipmentId}</Link> : null}
              <dl className="grid grid-cols-2 gap-2 text-sm">
                {"riderId" in selected.payload ? <Field k="Rider" v={String(selected.payload.riderId)} /> : null}
                {"distanceM" in selected.payload ? <Field k="Distance from destination" v={fmtDist(Number(selected.payload.distanceM))} /> : null}
                {"otpResult" in selected.payload ? <Field k="OTP result" v={String(selected.payload.otpResult)} /> : null}
                {"riskScore" in selected.payload ? <Field k="Risk score" v={String(selected.payload.riskScore)} /> : null}
                {"photoRef" in selected.payload ? <Field k="Photo reference" v={String(selected.payload.photoRef ?? "none")} /> : null}
                {"statusAfter" in selected.payload ? <Field k="Status before → after" v={`${selected.payload.statusBefore} → ${selected.payload.statusAfter}`} /> : null}
              </dl>
              <pre className="max-h-64 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-200">{JSON.stringify(selected.payload, null, 2)}</pre>
              <div className="space-y-1 font-mono text-[11px]"><div className="break-all text-slate-500">prev_hash {selected.prevHash}</div><div className={`break-all ${broken.has(selected.seq) ? "text-red-600" : "text-emerald-700"}`}>hash {selected.hash}</div></div>
              {isAdmin ? (
                <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50/50 p-3">
                  <div className="mb-2 flex items-center gap-2 text-sm font-medium text-amber-900"><FlaskConical className="size-4" />Integrity test: simulate an unauthorized edit</div>
                  <p className="mb-2 text-xs text-amber-900/80">Edits this stored record directly in the database, bypassing DoorProof, and rewrites it as a GREEN delivery. Run the integrity check to see the break, then restore it. Administrators only.</p>
                  <div className="flex gap-2">
                    {"__original" in selected.payload
                      ? <Button size="sm" variant="outline" disabled={pending} onClick={() => tamper(selected.seq, true)}><Undo2 />Restore original</Button>
                      : <Button size="sm" variant="red" disabled={pending} onClick={() => tamper(selected.seq, false)}><FlaskConical />Tamper with this record</Button>}
                  </div>
                </div>
              ) : null}
            </> : <p className="text-sm text-slate-500">No events yet.</p>}
          </CardContent></Card>
      </div>
    </div>
  );
}
function Field({ k, v }: { k: string; v: string }) { return <div className="rounded-lg bg-slate-50 p-2"><dt className="text-xs text-slate-500">{k}</dt><dd className="break-all font-medium">{v}</dd></div>; }
