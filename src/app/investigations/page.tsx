import Link from "next/link";
import { MessageCircle, Siren, Archive, ArrowRight } from "lucide-react";
import { loadCore } from "@/lib/data";
import { loadActorNames } from "@/lib/actors";
import { actorName } from "@/lib/actor-name";
import { requirePage } from "@/lib/auth";
import { matchGeofence } from "@/lib/risk";
import { twilioMode } from "@/lib/comm";
import { testRecipient } from "@/lib/twilio";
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
  const f = matchGeofence(a.distanceM, a.customerDistanceM);
  const parts = [`${fmtDist(f.nearestM)} from ${f.nearest === "customer" ? "the customer" : "the address"}`];
  if (a.claimedStatus === "UNDELIVERED") parts.push(a.callId ? "doorstep WhatsApp sent" : "customer never contacted", a.undeliveredReason ?? "");
  else parts.push(`OTP ${a.otpValid ? "ok" : a.otpProvided ? "wrong" : "missing"}`, a.proofType ? a.proofType.replace("+", " and ") : "no proof");
  return parts.filter(Boolean).join(" · ");
}

export default async function Exceptions() {
  await requirePage("/investigations");
  const [d, names] = await Promise.all([loadCore(), loadActorNames()]);
  const ship = new Map(d.shipments.map((s) => [s.id, s]));
  const cust = new Map(d.customers.map((c) => [c.id, c]));
  const rider = new Map(d.riders.map((r) => [r.id, r.name]));
  const att = new Map(d.attempts.map((a) => [a.id, a]));
  const isOpen = (s: string) => s === "OPEN" || s === "REVERIFY_REQUESTED";
  const open = d.investigations.filter((i) => isOpen(i.status)).sort((a, b) => b.riskScore - a.riskScore);
  const closed = d.investigations.filter((i) => !isOpen(i.status)).sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt));
  const ver = new Map(d.verifications.map((v) => [v.id, v]));
  const took = (a: Date, b: Date) => { const m = Math.max(1, Math.round((+new Date(b) - +new Date(a)) / 60000)); return m < 60 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} days`; };
  const awaiting = d.verifications.filter((v) => v.customerConfirmation === "PENDING");

  return (
    <div className="dp-rise space-y-4">
      <AutoRefresh />
      <PageHeader title="Exceptions" subtitle="Only the statuses DoorProof could not verify land here. Everything GREEN went straight through with no extra step." />

      <Card id="supervisor"><CardHeader><CardTitle className="flex items-center gap-2"><Siren className="size-4 text-red-600" />Needs a supervisor <span className="rounded-full bg-red-50 px-2 text-sm text-red-700">{open.length}</span></CardTitle>
        <CardDescription>RED statuses are held. The tracking status stays unchanged until a supervisor approves, rejects or sends the rider back.</CardDescription></CardHeader>
        <CardContent className="space-y-2">
          {open.length === 0 ? <p className="text-sm text-slate-500">Nothing is held right now.</p> : open.map((i) => {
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

      {/* Shown only while an AMBER status is waiting for the customer's YES or NO on WhatsApp. */}
      {awaiting.length > 0 ? <Card id="awaiting"><CardHeader><CardTitle className="flex items-center gap-2"><MessageCircle className="size-4 text-emerald-600" />Awaiting customer reply <span className="rounded-full bg-amber-50 px-2 text-sm text-amber-800">{awaiting.length}</span></CardTitle>
        <CardDescription>{twilioMode === "live"
          ? "The customer is asked on WhatsApp through Twilio. A YES or NO reply arrives through the webhook and this list updates by itself. The buttons record a reply given another way, such as by phone."
          : "Twilio is not connected, so the WhatsApp question is simulated. Record the customer's reply with the buttons."}</CardDescription>
        {twilioMode === "live" && !testRecipient() ? <p className="mt-2 rounded-md bg-amber-50 p-2 text-xs text-amber-800">The customers in this dataset have fictional numbers, so WhatsApp messages to them cannot be delivered. Set TWILIO_TEST_RECIPIENT to a WhatsApp number that has joined the Twilio sandbox to receive them there.</p> : null}
        </CardHeader>
        <CardContent className="space-y-2">
          {awaiting.map((v) => {
            const s = ship.get(v.shipmentId); const c = cust.get(s?.customerId ?? ""); const a = att.get(v.attemptId);
            return (
              <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/40 p-3 text-sm">
                <div>
                  <div className="flex items-center gap-2"><Link href={`/shipments/${v.shipmentId}`} className="font-medium hover:underline">{v.shipmentId}</Link><ClaimBadge c={a?.claimedStatus ?? "DELIVERED"} /><DecisionBadge d={v.decision} /></div>
                  <div className="text-xs text-slate-500">{c?.name} · {evidence(a)} · asked {fmtTime(v.createdAt)}</div>
                </div>
                <CustomerReply id={v.id} live={twilioMode === "live"} />
              </div>
            );
          })}
        </CardContent></Card> : null}

      <Card><CardHeader><CardTitle className="flex items-center gap-2"><Archive className="size-4 text-slate-500" />Closed cases <span className="text-sm font-normal text-slate-500">{closed.length}</span></CardTitle>
        <CardDescription>Every decision a supervisor took, what the rider claimed, the evidence behind it and what happened to the tracking status.</CardDescription></CardHeader>
        <CardContent className="space-y-2">
          {closed.length === 0 ? <p className="text-sm text-slate-500">No case has been closed yet.</p> : closed.map((i) => {
            const a = att.get(i.attemptId); const s = ship.get(i.shipmentId); const c = cust.get(s?.customerId ?? ""); const v = ver.get(i.verificationId);
            const claim = a?.claimedStatus === "UNDELIVERED" ? "Undelivered" : "Delivered";
            const approved = i.status === "APPROVED";
            return (
              <Link key={i.id} href={`/investigations/${i.id}`} className="group block rounded-lg border border-slate-200 p-3 text-sm transition-colors hover:border-blue-300 hover:bg-blue-50/30">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{i.shipmentId}</span><ClaimBadge c={a?.claimedStatus ?? "DELIVERED"} /><InvBadge s={i.status} />
                  {v ? <span className="text-xs text-slate-500">raised as <DecisionBadge d={v.decision} /> {i.riskScore}/100</span> : null}
                  <span className="ml-auto flex items-center gap-1.5 text-xs text-slate-500">Tracking now <StatusBadge s={s?.status ?? ""} /></span>
                </div>
                <p className="mt-1.5 text-slate-700">
                  {approved ? `${claim} claim approved, so the status was saved as ${claim.toUpperCase()}.` : `${claim} claim rejected, so the tracking status was not changed.`}
                  {" "}{rider.get(s?.riderId ?? "")} for {c?.name ?? "the customer"}: {evidence(a)}.
                </p>
                {i.resolution ? <p className="mt-1 rounded-md bg-slate-50 px-2 py-1 text-xs text-slate-600">Supervisor note: {i.resolution}</p> : null}
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span>Closed by {actorName(i.resolvedBy, names)}</span>
                  <span>{fmtTime(i.updatedAt)}</span>
                  <span>{took(i.createdAt, i.updatedAt)} after it was raised</span>
                  <span className="ml-auto flex items-center gap-1 text-blue-700 opacity-0 transition-opacity group-hover:opacity-100">Open case <ArrowRight className="size-3" /></span>
                </div>
              </Link>
            );
          })}
        </CardContent></Card>
    </div>
  );
}
