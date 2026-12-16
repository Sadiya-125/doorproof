import Link from "next/link";
import { loadCore } from "@/lib/data";
import { requirePage } from "@/lib/auth";
import { riderRisk, relationships } from "@/lib/predictive";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScoreBars } from "@/components/charts";
export const dynamic = "force-dynamic";

export default async function Insights() {
  await requirePage("/insights");
  const d = await loadCore();
  const risks = riderRisk(d);
  const rel = relationships(d);
  const top = risks[0];
  return (
    <div className="dp-rise space-y-4">
      <PageHeader title="Insights" subtitle="Which riders and rider-customer pairs to watch, from stored delivery history. Every point traces to a named factor. This is a transparent weighted rule model, not a trained ML model." />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="flex flex-col lg:col-span-2"><CardHeader><CardTitle>Rider risk indicator</CardTitle><CardDescription>Score 0 to 100 · LOW below 25 · ELEVATED 25 to 49 · HIGH 50 and above</CardDescription></CardHeader>
          <CardContent className="relative min-h-64 flex-1"><ScoreBars fill data={risks.map((r) => ({ name: r.name.split(" ")[0], score: r.score }))} /></CardContent></Card>
        {top ? <Card><CardHeader><CardTitle>Highest predicted risk</CardTitle><CardDescription>{top.name} · {top.hub}</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-baseline gap-2"><span className="font-display text-4xl font-semibold tabular-nums">{top.score}</span><Badge tone={top.band === "HIGH" ? "red" : top.band === "ELEVATED" ? "amber" : "green"}>{top.band}</Badge></div>
            {top.factors.map((f) => <FactorBar key={f.label} f={f} />)}
            <p className="text-xs text-slate-500">Suggested action: {top.band === "HIGH" ? "require OTP and photo on every drop and route all AMBER claims to supervisor review for 7 days." : top.band === "ELEVATED" ? "spot-check 1 in 3 deliveries with customer WhatsApp confirmation." : "no action."}</p>
          </CardContent></Card> : null}
      </div>
      <Card><CardHeader><CardTitle>Contributing factors by rider</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2.5">Rider</th><th className="px-3 py-2.5">Score</th><th className="px-3 py-2.5">Failed attempts</th><th className="px-3 py-2.5">Route deviation</th><th className="px-3 py-2.5">Undelivered, no contact</th><th className="px-3 py-2.5">Timing</th><th className="px-3 py-2.5">Bursts</th><th className="px-3 py-2.5">Disputes</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {risks.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2.5"><div className="font-medium">{r.name}</div><div className="text-xs text-slate-500">{r.id} · {r.attempts} attempts</div></td>
                    <td className="px-3 py-2.5"><span className="font-semibold tabular-nums">{r.score}</span> <Badge tone={r.band === "HIGH" ? "red" : r.band === "ELEVATED" ? "amber" : "green"}>{r.band}</Badge></td>
                    {r.factors.map((f) => <td key={f.label} className="px-3 py-2.5" title={f.detail}><span className="tabular-nums">{f.points}</span><span className="text-xs text-slate-400">/{f.max}</span><div className="text-[11px] text-slate-500">{f.detail}</div></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent></Card>
      <Card><CardHeader><CardTitle>Relationship analysis</CardTitle><CardDescription>Rider and customer pairs linked by RED attempts or repeat disputes</CardDescription></CardHeader>
        <CardContent>
          {rel.length === 0 ? <p className="text-sm text-slate-500">No suspicious relationships found.</p> : (
            <div className="grid gap-2 md:grid-cols-2">
              {rel.map((p) => (
                <div key={p.rider + p.customer} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm">
                  <span className="rounded-md bg-blue-800 px-2 py-1 text-xs text-white">{p.rider}</span>
                  <span className="relative h-px flex-1 bg-slate-300"><span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded bg-white px-1 text-[10px] text-red-600">{p.red} RED · {p.amber} AMBER</span></span>
                  <span className="rounded-md bg-slate-100 px-2 py-1 text-xs">{p.customer}{p.disputes ? ` · ${p.disputes} disputes` : ""}</span>
                  <span className="flex flex-col text-[10px]">{p.shipments.map((s) => <Link key={s} href={`/shipments/${s}`} className="text-blue-700 hover:underline">{s}</Link>)}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent></Card>
    </div>
  );
}

function FactorBar({ f }: { f: { label: string; points: number; max: number; detail: string } }) {
  return (
    <div>
      <div className="flex justify-between text-xs"><span className="text-slate-700">{f.label}</span><span className="tabular-nums text-slate-500">{f.points}/{f.max}</span></div>
      <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-blue-600" style={{ width: `${(f.points / f.max) * 100}%` }} /></div>
      <div className="mt-0.5 text-[11px] text-slate-500">{f.detail}</div>
    </div>
  );
}
