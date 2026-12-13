"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { DecisionBadge, StatusBadge, VerificationBadge } from "@/components/status";
import { buttonVariants } from "@/components/ui/button";

export interface Row { id: string; awb: string; customer: string; rider: string; hub: string; status: string; verificationState: string; decision: string | null; score: number | null; description: string }

export function ShipmentTable({ rows, limit }: { rows: Row[]; limit?: number }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ALL");
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) => (status === "ALL" || r.status === status || r.verificationState === status) && (!t || [r.id, r.awb, r.customer, r.rider, r.hub, r.description].some((x) => x.toLowerCase().includes(t))));
  }, [rows, q, status]);
  const shown = limit && !q && status === "ALL" ? filtered.slice(0, limit) : filtered;
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-slate-400" />
          <Input aria-label="Search shipments" placeholder="Search SHP-1001, AWB, customer, rider, hub..." value={q} onChange={(e) => setQ(e.target.value)} className="pl-8" />
        </div>
        <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm">
          <option value="ALL">All statuses</option>
          <option value="OUT_FOR_DELIVERY">Out for delivery</option>
          <option value="DELIVERED">Delivered</option>
          <option value="HELD_FOR_INVESTIGATION">Held for investigation</option>
          <option value="AWAITING_CONFIRMATION">Awaiting confirmation</option>
          <option value="REVERIFY_REQUIRED">Reverify required</option>
          <option value="CLAIM_REJECTED">Claim rejected</option>
        </select>
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr><th className="px-3 py-2.5">Shipment</th><th className="px-3 py-2.5">Customer</th><th className="px-3 py-2.5">Rider</th><th className="px-3 py-2.5">Official status</th><th className="px-3 py-2.5">DoorProof</th><th className="px-3 py-2.5">Last decision</th><th className="px-3 py-2.5"></th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.length === 0 ? <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">No shipments match your search.</td></tr> : shown.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50/70">
                <td className="px-3 py-2.5"><Link href={`/shipments/${r.id}`} className="font-medium text-slate-900 hover:underline">{r.id}</Link><div className="text-xs text-slate-500">{r.awb} · {r.description}</div></td>
                <td className="px-3 py-2.5">{r.customer}<div className="text-xs text-slate-500">{r.hub}</div></td>
                <td className="px-3 py-2.5">{r.rider}</td>
                <td className="px-3 py-2.5"><StatusBadge s={r.status} /></td>
                <td className="px-3 py-2.5"><VerificationBadge s={r.verificationState} /></td>
                <td className="px-3 py-2.5">{r.decision ? <span className="flex items-center gap-2"><DecisionBadge d={r.decision} /><span className="tabular-nums text-xs text-slate-500">{r.score}</span></span> : <span className="text-xs text-slate-400">None</span>}</td>
                <td className="px-3 py-2.5 text-right">{r.status !== "DELIVERED" ? <Link href={`/rider?shipment=${r.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>Simulate</Link> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {limit && shown.length < filtered.length ? <div className="mt-3 text-right"><Link href="/shipments" className="text-sm font-medium text-blue-700 hover:underline">View all {filtered.length} shipments</Link></div> : null}
    </div>
  );
}
