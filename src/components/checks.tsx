import { CheckCircle2, AlertTriangle, XCircle } from "lucide-react";
import type { Check } from "@/lib/risk";
export function ChecksList({ checks }: { checks: Check[] }) {
  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
      {checks.map((c) => (
        <li key={c.key} className="flex items-start gap-3 px-3 py-2.5 text-sm">
          {c.status === "pass" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : c.status === "warn" ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-red-600" />}
          <div className="min-w-0 flex-1"><div className="font-medium text-slate-800">{c.label}</div><div className="text-xs text-slate-500">{c.detail}</div></div>
          <span className={`tabular-nums text-xs font-semibold ${c.points ? "text-slate-800" : "text-slate-300"}`}>+{c.points}</span>
        </li>
      ))}
    </ul>
  );
}
export function ScoreGauge({ score, decision }: { score: number; decision: string }) {
  const color = decision === "GREEN" ? "#33a44c" : decision === "AMBER" ? "#f59e0b" : "#ef4444";
  return (
    <div className="relative size-28" role="img" aria-label={`Risk score ${score} of 100`}>
      <svg viewBox="0 0 36 36" className="size-28 -rotate-90"><circle cx="18" cy="18" r="15.9" fill="none" stroke="#e2e8f0" strokeWidth="3" /><circle cx="18" cy="18" r="15.9" fill="none" stroke={color} strokeWidth="3" strokeDasharray={`${score} 100`} strokeLinecap="round" /></svg>
      <div className="absolute inset-0 grid place-items-center text-center"><div><div className="font-display text-3xl font-semibold tabular-nums">{score}</div><div className="text-[10px] uppercase tracking-wide text-slate-500">risk / 100</div></div></div>
    </div>
  );
}
