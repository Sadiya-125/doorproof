import Link from "next/link";
import { loadCore } from "@/lib/data";
import { getSession } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DecisionBadge } from "@/components/status";
import { CustomerReply } from "@/components/customer-reply";
import { fmtDist, fmtTime } from "@/lib/utils";
export const dynamic = "force-dynamic";

export default async function Verification() {
  const [d, s] = await Promise.all([loadCore(), getSession()]);
  const att = new Map(d.attempts.map((a) => [a.id, a]));
  const cust = new Map(d.customers.map((c) => [c.id, c]));
  const ship = new Map(d.shipments.map((x) => [x.id, x]));
  const pending = d.verifications.filter((v) => v.customerConfirmation === "PENDING");
  const canAct = s?.role === "admin" || s?.role === "supervisor";
  return (
    <div className="dp-rise space-y-4">
      <PageHeader title="Verification Centre" subtitle="Every status claim and the decision DoorProof made on it. AMBER claims wait for the customer to confirm on WhatsApp." />
      <Card><CardHeader><CardTitle>Awaiting customer confirmation</CardTitle><CardDescription>WhatsApp confirmation requests. Without Twilio credentials the customer reply is simulated with these buttons.</CardDescription></CardHeader>
        <CardContent className="space-y-2">
          {pending.length === 0 ? <p className="text-sm text-slate-500">No AMBER claims are waiting. Submit an AMBER scenario from the Rider Simulator.</p> : pending.map((v) => {
            const c = cust.get(ship.get(v.shipmentId)?.customerId ?? "");
            return (
              <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/40 p-3 text-sm">
                <div><Link href={`/shipments/${v.shipmentId}`} className="font-medium hover:underline">{v.shipmentId}</Link> <span className="text-slate-500">· {c?.name} · {c?.phone} · score {v.riskScore}</span></div>
                {canAct ? <CustomerReply id={v.id} /> : <span className="text-xs text-slate-500">Supervisor role required</span>}
              </div>
            );
          })}
        </CardContent></Card>
      <Card><CardHeader><CardTitle>All verification decisions</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2.5">Time</th><th className="px-3 py-2.5">Shipment</th><th className="px-3 py-2.5">Distance</th><th className="px-3 py-2.5">OTP</th><th className="px-3 py-2.5">Score</th><th className="px-3 py-2.5">Decision</th><th className="px-3 py-2.5">Top reasons</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {d.verifications.map((v) => { const a = att.get(v.attemptId); return (
                  <tr key={v.id}>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-500">{fmtTime(v.createdAt)}</td>
                    <td className="px-3 py-2.5"><Link href={`/shipments/${v.shipmentId}`} className="font-medium hover:underline">{v.shipmentId}</Link></td>
                    <td className="px-3 py-2.5">{a ? fmtDist(a.distanceM) : ""}</td>
                    <td className="px-3 py-2.5 text-xs">{a?.otpValid ? "Verified" : a?.otpProvided ? "Mismatch" : "Missing"}</td>
                    <td className="px-3 py-2.5 font-semibold tabular-nums">{v.riskScore}</td>
                    <td className="px-3 py-2.5"><DecisionBadge d={v.decision} /></td>
                    <td className="max-w-md px-3 py-2.5 text-xs text-slate-600">{(v.reasons as string[]).slice(0, 2).join(" · ")}</td>
                  </tr>); })}
              </tbody>
            </table>
          </div>
        </CardContent></Card>
    </div>
  );
}
