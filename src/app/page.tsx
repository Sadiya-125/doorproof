import Link from "next/link";
import { Package, ShieldCheck, ShieldAlert, Siren, Gauge, ArrowRight } from "lucide-react";
import { loadCore, activityByDay } from "@/lib/data";
import { requirePage } from "@/lib/auth";
import { matchGeofence } from "@/lib/risk";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { RiskDonut, ActivityChart, RiderChart } from "@/components/charts";
import { DecisionBadge } from "@/components/status";
import { buttonVariants } from "@/components/ui/button";
import { fmtDist, fmtTime } from "@/lib/utils";
import { ComplaintShield } from "@/components/complaint-shield";
import { NetworkMap } from "@/components/network-map";
import { HUBS } from "@/lib/db/seed";

export const dynamic = "force-dynamic";

export default async function Overview() {
  await requirePage("/");
  const d = await loadCore();
  const by = (k: string) => d.verifications.filter((v) => v.decision === k).length;
  const verifiedDelivered = d.shipments.filter((s) => s.status === "DELIVERED").length;
  const pending = d.investigations.filter((i) => i.status === "OPEN" || i.status === "REVERIFY_REQUESTED").length;
  const attempted = new Set(d.attempts.map((a) => a.shipmentId)).size;
  const rate = attempted ? Math.round((verifiedDelivered / attempted) * 100) : 0;

  const days = activityByDay(d.verifications);
  const attemptRider = new Map(d.attempts.map((a) => [a.id, a.riderId]));
  const riderStats = d.riders.map((r) => ({ rider: r.name, GREEN: 0, AMBER: 0, RED: 0, id: r.id }));
  for (const v of d.verifications) {
    const rs = riderStats.find((x) => x.id === attemptRider.get(v.attemptId));
    if (rs) rs[v.decision as "GREEN"]++;
  }
  const alerts = d.verifications.filter((v) => v.decision === "RED").slice(0, 6);
  const attemptById = new Map(d.attempts.map((a) => [a.id, a]));
  const riderName = new Map(d.riders.map((r) => [r.id, r.name]));

  const denied = d.verifications.filter((v) => v.customerConfirmation === "DENIED").length;
  const stopped = by("RED") + denied;
  const autoPct = d.verifications.length ? Math.round((by("GREEN") / d.verifications.length) * 100) : 0;
  const decisionByAttempt = new Map(d.verifications.map((v) => [v.attemptId, v.decision]));
  const mapAttempts = d.attempts.map((a) => ({ lat: a.lat, lng: a.lng, decision: decisionByAttempt.get(a.id) ?? "", shipmentId: a.shipmentId }));
  const hubs = HUBS.map((h) => ({ ...h, open: d.investigations.filter((i) => (i.status === "OPEN" || i.status === "REVERIFY_REQUESTED") && d.shipments.find((s) => s.id === i.shipmentId)?.hub === h.name).length }));
  const undelivered = d.attempts.filter((a) => a.claimedStatus === "UNDELIVERED").length;

  const kpis = [
    { label: "Total shipments", value: d.shipments.length, icon: Package, tone: "text-slate-700 bg-slate-100", hint: `across ${HUBS.length} hubs` },
    { label: "Verified Delivered", value: verifiedDelivered, icon: ShieldCheck, tone: "text-emerald-700 bg-emerald-50", hint: "OTP and location checked" },
    { label: "Undelivered claims checked", value: undelivered, icon: ShieldAlert, tone: "text-blue-700 bg-blue-50", hint: "doorstep contact validated" },
    { label: "Open exceptions", value: pending, icon: Siren, tone: "text-amber-700 bg-amber-50", hint: "held for review or reply" },
    { label: "Delivered rate", value: `${rate}%`, icon: Gauge, tone: "text-emerald-700 bg-emerald-50", hint: "verified Delivered of attempted" },
  ];

  return (
    <div className="dp-rise space-y-6">
      <PageHeader title="Operations Control Tower" subtitle="Every delivery status gets checked at the door, before it's saved."
        actions={<div className="flex gap-2"><Link href="/shipments" className={buttonVariants({ variant: "outline" })}>All shipments</Link><Link href="/rider" className={buttonVariants()}>Open Rider App <ArrowRight /></Link></div>} />
      <ComplaintShield stopped={stopped} autoVerifiedPct={autoPct} total={d.verifications.length} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {kpis.map((k) => (
          <Card key={k.label}><CardContent className="flex items-start justify-between p-5">
            <div><div className="text-xs font-medium text-slate-500">{k.label}</div><div className="mt-1 font-display text-3xl font-semibold tabular-nums">{k.value}</div>{k.hint ? <div className="text-[11px] text-slate-400">{k.hint}</div> : null}</div>
            <span className={`grid size-9 place-items-center rounded-lg ${k.tone}`}><k.icon className="size-4" /></span>
          </CardContent></Card>
        ))}
      </div>
      <Card><CardHeader><CardTitle>Network map</CardTitle><CardDescription>Hubs (navy) and where each status was captured, coloured by decision. Seeded rider locations are simulated. Click a dot to open the shipment.</CardDescription></CardHeader>
        <CardContent><NetworkMap hubs={hubs} attempts={mapAttempts} /></CardContent></Card>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card><CardHeader><CardTitle>Decision mix</CardTitle><CardDescription>Decisions on all delivery attempts</CardDescription></CardHeader>
          <CardContent>
            <RiskDonut data={[{ name: "GREEN", value: by("GREEN") }, { name: "AMBER", value: by("AMBER") }, { name: "RED", value: by("RED") }]} />
            <div className="mt-2 flex justify-center gap-4 text-xs text-slate-600">
              <span>GREEN {by("GREEN")}</span><span>AMBER {by("AMBER")}</span><span>RED {by("RED")}</span>
            </div>
          </CardContent></Card>
        <Card className="flex flex-col lg:col-span-2"><CardHeader><CardTitle>Statuses checked per day</CardTitle><CardDescription>Verification decisions per day, last 7 days (IST)</CardDescription></CardHeader>
          <CardContent className="relative min-h-64 flex-1"><ActivityChart fill data={days} /></CardContent></Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="flex flex-col lg:col-span-2"><CardHeader><CardTitle>Rider performance</CardTitle><CardDescription>Verification outcomes by rider</CardDescription></CardHeader>
          <CardContent className="relative min-h-64 flex-1"><RiderChart fill data={riderStats} /></CardContent></Card>
        <Card><CardHeader><CardTitle>Latest held statuses</CardTitle><CardDescription>Most recent RED decisions</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {alerts.length === 0 ? <p className="text-sm text-slate-500">No statuses held yet.</p> : alerts.map((a) => {
              const at = attemptById.get(a.attemptId);
              return (
                <Link key={a.id} href={`/shipments/${a.shipmentId}`} className="flex items-center justify-between rounded-lg border border-slate-100 p-2.5 text-sm hover:bg-slate-50">
                  <div><div className="font-medium">{a.shipmentId}</div><div className="text-xs text-slate-500">{riderName.get(at?.riderId ?? "")} · {at ? fmtDist(matchGeofence(at.distanceM, at.customerDistanceM).nearestM) : ""} · {fmtTime(a.createdAt)}</div></div>
                  <div className="flex items-center gap-2"><span className="tabular-nums text-sm font-semibold text-red-600">{a.riskScore}</span><DecisionBadge d={a.decision} /></div>
                </Link>
              );
            })}
          </CardContent></Card>
      </div>
    </div>
  );
}

