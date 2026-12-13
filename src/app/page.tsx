import Link from "next/link";
import { Package, ShieldCheck, ShieldAlert, Siren, Gauge, ArrowRight } from "lucide-react";
import { loadCore, tableRows } from "@/lib/data";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { RiskDonut, ActivityChart, RiderChart } from "@/components/charts";
import { DecisionBadge } from "@/components/status";
import { ShipmentTable } from "@/components/shipment-table";
import { buttonVariants } from "@/components/ui/button";
import { fmtDist, fmtTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function Overview() {
  const d = await loadCore();
  const by = (k: string) => d.verifications.filter((v) => v.decision === k).length;
  const verifiedDelivered = d.shipments.filter((s) => s.status === "DELIVERED").length;
  const pending = d.investigations.filter((i) => i.status === "OPEN" || i.status === "REVERIFY_REQUESTED").length;
  const attempted = new Set(d.attempts.map((a) => a.shipmentId)).size;
  const rate = attempted ? Math.round((verifiedDelivered / attempted) * 100) : 0;

  const days: { day: string; GREEN: number; AMBER: number; RED: number }[] = [];
  const fmtDay = (dt: Date) => new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", timeZone: "Asia/Kolkata" }).format(dt);
  for (let i = 6; i >= 0; i--) days.push({ day: fmtDay(new Date(Date.now() - i * 86400000)), GREEN: 0, AMBER: 0, RED: 0 });
  for (const v of d.verifications) {
    const row = days.find((x) => x.day === fmtDay(new Date(v.createdAt)));
    if (row) row[v.decision as "GREEN"]++;
  }
  const attemptRider = new Map(d.attempts.map((a) => [a.id, a.riderId]));
  const riderStats = d.riders.map((r) => ({ rider: r.name, GREEN: 0, AMBER: 0, RED: 0, id: r.id }));
  for (const v of d.verifications) {
    const rs = riderStats.find((x) => x.id === attemptRider.get(v.attemptId));
    if (rs) rs[v.decision as "GREEN"]++;
  }
  const alerts = d.verifications.filter((v) => v.decision === "RED").slice(0, 6);
  const attemptById = new Map(d.attempts.map((a) => [a.id, a]));
  const riderName = new Map(d.riders.map((r) => [r.id, r.name]));

  const kpis = [
    { label: "Total shipments", value: d.shipments.length, icon: Package, tone: "text-slate-700 bg-slate-100" },
    { label: "Verified deliveries", value: verifiedDelivered, icon: ShieldCheck, tone: "text-emerald-700 bg-emerald-50" },
    { label: "Suspicious attempts", value: by("RED"), icon: ShieldAlert, tone: "text-red-700 bg-red-50" },
    { label: "Pending investigations", value: pending, icon: Siren, tone: "text-amber-700 bg-amber-50" },
    { label: "Verification rate", value: `${rate}%`, icon: Gauge, tone: "text-blue-700 bg-blue-50", hint: "verified of attempted shipments" },
  ];

  return (
    <div className="dp-rise space-y-6">
      <PageHeader title="Operations Control Tower" subtitle="Every delivery status gets checked at the door, before it's saved. Live figures from the DoorProof database."
        actions={<Link href="/rider" className={buttonVariants()}>Simulate a delivery <ArrowRight /></Link>} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {kpis.map((k) => (
          <Card key={k.label}><CardContent className="flex items-start justify-between p-5">
            <div><div className="text-xs font-medium text-slate-500">{k.label}</div><div className="mt-1 font-display text-3xl font-semibold tabular-nums">{k.value}</div>{k.hint ? <div className="text-[11px] text-slate-400">{k.hint}</div> : null}</div>
            <span className={`grid size-9 place-items-center rounded-lg ${k.tone}`}><k.icon className="size-4" /></span>
          </CardContent></Card>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card><CardHeader><CardTitle>Fraud risk distribution</CardTitle><CardDescription>Decisions on all delivery attempts</CardDescription></CardHeader>
          <CardContent>
            <RiskDonut data={[{ name: "GREEN", value: by("GREEN") }, { name: "AMBER", value: by("AMBER") }, { name: "RED", value: by("RED") }]} />
            <div className="mt-2 flex justify-center gap-4 text-xs text-slate-600">
              <span>GREEN {by("GREEN")}</span><span>AMBER {by("AMBER")}</span><span>RED {by("RED")}</span>
            </div>
          </CardContent></Card>
        <Card className="lg:col-span-2"><CardHeader><CardTitle>Shipment activity timeline</CardTitle><CardDescription>Verification decisions per day, last 7 days (IST)</CardDescription></CardHeader>
          <CardContent><ActivityChart data={days} /></CardContent></Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardHeader><CardTitle>Rider performance</CardTitle><CardDescription>Verification outcomes by rider</CardDescription></CardHeader>
          <CardContent><RiderChart data={riderStats} /></CardContent></Card>
        <Card><CardHeader><CardTitle>Recent fraud alerts</CardTitle><CardDescription>Latest RED decisions</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {alerts.length === 0 ? <p className="text-sm text-slate-500">No suspicious attempts yet.</p> : alerts.map((a) => {
              const at = attemptById.get(a.attemptId);
              return (
                <Link key={a.id} href={`/shipments/${a.shipmentId}`} className="flex items-center justify-between rounded-lg border border-slate-100 p-2.5 text-sm hover:bg-slate-50">
                  <div><div className="font-medium">{a.shipmentId}</div><div className="text-xs text-slate-500">{riderName.get(at?.riderId ?? "")} · {at ? fmtDist(at.distanceM) : ""} · {fmtTime(a.createdAt)}</div></div>
                  <div className="flex items-center gap-2"><span className="tabular-nums text-sm font-semibold text-red-600">{a.riskScore}</span><DecisionBadge d={a.decision} /></div>
                </Link>
              );
            })}
          </CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Shipments</CardTitle><CardDescription>Search by shipment, AWB, customer, rider or hub</CardDescription></CardHeader>
        <CardContent><ShipmentTable rows={tableRows(d)} limit={10} /></CardContent></Card>
    </div>
  );
}

