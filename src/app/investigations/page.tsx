import Link from "next/link";
import { loadCore } from "@/lib/data";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { InvBadge, StatusBadge } from "@/components/status";
import { buttonVariants } from "@/components/ui/button";
import { fmtDist, fmtTime } from "@/lib/utils";
export const dynamic = "force-dynamic";

export default async function Investigations() {
  const d = await loadCore();
  const ship = new Map(d.shipments.map((s) => [s.id, s]));
  const rider = new Map(d.riders.map((r) => [r.id, r.name]));
  const att = new Map(d.attempts.map((a) => [a.id, a]));
  const ver = new Map(d.verifications.map((v) => [v.id, v]));
  const order = (s: string) => (s === "OPEN" ? 0 : s === "REVERIFY_REQUESTED" ? 1 : 2);
  const rows = [...d.investigations].sort((a, b) => order(a.status) - order(b.status) || b.riskScore - a.riskScore);
  const open = rows.filter((r) => order(r.status) < 2).length;
  return (
    <div className="dp-rise">
      <PageHeader title="Fraud Investigation Centre" subtitle={`${open} cases need a supervisor. RED attempts never reach the official tracking status until a supervisor approves them.`} />
      <Card><CardContent className="pt-5">
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2.5">Case</th><th className="px-3 py-2.5">Shipment</th><th className="px-3 py-2.5">Rider</th><th className="px-3 py-2.5">Risk</th><th className="px-3 py-2.5">Evidence</th><th className="px-3 py-2.5">Customer confirmation</th><th className="px-3 py-2.5">Official status</th><th className="px-3 py-2.5">Case status</th><th className="px-3 py-2.5"></th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? <tr><td colSpan={9} className="px-3 py-8 text-center text-slate-500">No investigations. Submit a RED attempt from the Rider Simulator to create one.</td></tr> : rows.map((i) => {
                const s = ship.get(i.shipmentId)!; const a = att.get(i.attemptId); const v = ver.get(i.verificationId);
                return (
                  <tr key={i.id} className={order(i.status) < 2 ? "bg-red-50/30" : ""}>
                    <td className="px-3 py-2.5"><div className="font-mono text-xs">{i.id}</div><div className="text-xs text-slate-500">{fmtTime(i.createdAt)}</div></td>
                    <td className="px-3 py-2.5 font-medium">{i.shipmentId}<div className="text-xs font-normal text-slate-500">{s?.awb}</div></td>
                    <td className="px-3 py-2.5">{rider.get(s?.riderId ?? "")}</td>
                    <td className="px-3 py-2.5"><span className={`font-semibold tabular-nums ${i.riskScore >= 60 ? "text-red-600" : "text-amber-600"}`}>{i.riskScore}</span></td>
                    <td className="px-3 py-2.5 text-xs text-slate-600">{a ? `${fmtDist(a.distanceM)} · OTP ${a.otpValid ? "ok" : a.otpProvided ? "wrong" : "missing"} · ${a.photoRef ? "photo" : "no photo"}` : ""}</td>
                    <td className="px-3 py-2.5 text-xs">{v?.customerConfirmation.replaceAll("_", " ")}</td>
                    <td className="px-3 py-2.5"><StatusBadge s={s?.status ?? ""} /></td>
                    <td className="px-3 py-2.5"><InvBadge s={i.status} /></td>
                    <td className="px-3 py-2.5 text-right"><Link href={`/investigations/${i.id}`} className={buttonVariants({ variant: order(i.status) < 2 ? "default" : "outline", size: "sm" })}>{order(i.status) < 2 ? "Review" : "View"}</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent></Card>
    </div>
  );
}
