import Link from "next/link";
import { MessageCircle, Siren, Archive } from "lucide-react";
import { loadCore } from "@/lib/data";
import { getSession } from "@/lib/auth";
import { twilioMode } from "@/lib/comm";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ClaimBadge, DecisionBadge, InvBadge, StatusBadge } from "@/components/status";
import { CustomerReply } from "@/components/customer-reply";
import { AutoRefresh } from "@/components/auto-refresh";
import { buttonVariants } from "@/components/ui/button";
import { fmtDist, fmtTime } from "@/lib/utils";
export const dynamic = "force-dynamic";

type Att = Awaited<ReturnType<typeof loadCore>>["attempts"][number];
function evidence(a?: Att) {
  if (!a) return "";
  const parts = [fmtDist(a.distanceM)];
  if (a.claimedStatus === "UNDELIVERED") parts.push(a.callId ? "masked call logged" : "no call", a.undeliveredReason ?? "");
  else parts.push(`OTP ${a.otpValid ? "ok" : a.otpProvided ? "wrong" : "missing"}`, a.proofType ?? "no proof");
  return parts.filter(Boolean).join(" · ");
}

export default async function Exceptions() {
  const [d, session] = await Promise.all([loadCore(), getSession()]);
  const canAct = session?.role === "admin" || session?.role === "supervisor";
  const ship = new Map(d.shipments.map((s) => [s.id, s]));
  const cust = new Map(d.customers.map((c) => [c.id, c]));
  const rider = new Map(d.riders.map((r) => [r.id, r.name]));
  const att = new Map(d.attempts.map((a) => [a.id, a]));
  const isOpen = (s: string) => s === "OPEN" || s === "REVERIFY_REQUESTED";
  const open = d.investigations.filter((i) => isOpen(i.status)).sort((a, b) => b.riskScore - a.riskScore);
  const closed = d.investigations.filter((i) => !isOpen(i.status));
  const awaiting = d.verifications.filter((v) => v.customerConfirmation === "PENDING");

  return (
    <div className="dp-rise space-y-4">
      <AutoRefresh />
      <PageHeader title="Exceptions" subtitle="Only the statuses DoorProof could not verify land here. Everything GREEN went straight through with no extra step." />

      <Card id="supervisor"><CardHeader><CardTitle className="flex items-center gap-2"><Siren className="size-4 text-red-600" />Needs a supervisor <span className="rounded-full bg-red-50 px-2 text-sm text-red-700">{open.length}</span></CardTitle>
        <CardDescription>RED statuses are held. The tracking status stays unchanged until a supervisor approves, rejects or sends the rider back.</CardDescription></CardHeader>
        <CardContent className="space-y-2">
          {open.length === 0 ? <p className="text-sm text-slate-500">Nothing is held. Try the Fake delivery scenario in the Rider App.</p> : open.map((i) => {
            const s = ship.get(i.shipmentId); const a = att.get(i.attemptId);
            return (
              <div key={i.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-red-100 bg-red-50/40 p-3 text-sm">
                <span className="w-10 font-display text-xl font-semibold tabular-nums text-red-600">{i.riskScore}</span>
                <div className="min-w-48 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-medium">{i.shipmentId}<ClaimBadge c={a?.claimedStatus ?? "DELIVERED"} /><InvBadge s={i.status} /></div>
                  <div className="text-xs text-slate-500">{rider.get(s?.riderId ?? "")} · {evidence(a)} · {fmtTime(i.createdAt)}</div>
                  {i.resolution ? <div className="text-xs text-slate-600">{i.resolution}</div> : null}
                </div>
                <StatusBadge s={s?.status ?? ""} />
                <Link href={`/investigations/${i.id}`} className={buttonVariants({ size: "sm" })}>Review</Link>
              </div>
            );
          })}
        </CardContent></Card>

      <Card id="awaiting"><CardHeader><CardTitle className="flex items-center gap-2"><MessageCircle className="size-4 text-emerald-600" />Awaiting customer reply <span className="rounded-full bg-amber-50 px-2 text-sm text-amber-800">{awaiting.length}</span></CardTitle>
        <CardDescription>{twilioMode === "live"
          ? "The customer was asked on WhatsApp. Their YES or NO reply arrives through the Twilio webhook and this list updates by itself."
          : "Twilio is not connected, so the WhatsApp question is simulated. Record the customer's reply with the buttons."}</CardDescription></CardHeader>
        <CardContent className="space-y-2">
          {awaiting.length === 0 ? <p className="text-sm text-slate-500">No one is waiting. Try the Unclear delivery scenario in the Rider App.</p> : awaiting.map((v) => {
            const s = ship.get(v.shipmentId); const c = cust.get(s?.customerId ?? ""); const a = att.get(v.attemptId);
            return (
              <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/40 p-3 text-sm">
                <div>
                  <div className="flex items-center gap-2"><Link href={`/shipments/${v.shipmentId}`} className="font-medium hover:underline">{v.shipmentId}</Link><ClaimBadge c={a?.claimedStatus ?? "DELIVERED"} /><DecisionBadge d={v.decision} /></div>
                  <div className="text-xs text-slate-500">{c?.name} · {evidence(a)} · asked {fmtTime(v.createdAt)}</div>
                </div>
                {canAct ? <CustomerReply id={v.id} live={twilioMode === "live"} /> : <span className="text-xs text-slate-500">Supervisor role required</span>}
              </div>
            );
          })}
        </CardContent></Card>

      <Card><CardHeader><CardTitle className="flex items-center gap-2"><Archive className="size-4 text-slate-500" />Closed cases <span className="text-sm font-normal text-slate-500">{closed.length}</span></CardTitle></CardHeader>
        <CardContent>
          <details>
            <summary className="cursor-pointer text-sm text-blue-700">Show closed cases</summary>
            <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {closed.map((i) => { const a = att.get(i.attemptId); return (
                <Link key={i.id} href={`/investigations/${i.id}`} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50">
                  <span className="w-20 font-medium">{i.shipmentId}</span><ClaimBadge c={a?.claimedStatus ?? "DELIVERED"} /><InvBadge s={i.status} />
                  <span className="flex-1 truncate text-xs text-slate-500">{i.resolution ?? ""}</span><span className="text-xs text-slate-400">{fmtTime(i.updatedAt)}</span>
                </Link>); })}
            </div>
          </details>
        </CardContent></Card>
    </div>
  );
}
