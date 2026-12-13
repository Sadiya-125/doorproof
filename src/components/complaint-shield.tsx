"use client";
import { useState } from "react";
import { ShieldCheck } from "lucide-react";

// From the Blue Dart problem statement: ~40,000 complaint calls a month, ~50% caused by wrong statuses.
const MONTHLY_CALLS = 40_000;
const WRONG_STATUS_SHARE = 0.5;

export function ComplaintShield({ stopped, autoVerifiedPct, total }: { stopped: number; autoVerifiedPct: number; total: number }) {
  const [catchRate, setCatchRate] = useState(60);
  const wrongStatusCalls = MONTHLY_CALLS * WRONG_STATUS_SHARE;
  const avoided = Math.round((wrongStatusCalls * catchRate) / 100);
  const fmt = (n: number) => n.toLocaleString("en-IN");
  return (
    <section aria-labelledby="shield-title" className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-blue-800 via-blue-700 to-blue-600 p-6 text-white shadow-sm">
      <div className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full border-[28px] border-white/5" />
      <div className="relative grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="flex flex-col">
          <h2 id="shield-title" className="flex items-center gap-2 font-display text-xl font-semibold"><ShieldCheck className="size-5 text-emerald-300" />Complaint Shield</h2>
          <p className="mt-1 max-w-lg text-sm text-blue-100">A wrong status stopped at the door is a complaint call that never happens.</p>
          <div className="mt-5 grid flex-1 grid-cols-3 gap-2 sm:gap-3">
            <Stat value={fmt(stopped)} label="wrong statuses stopped before reaching tracking" />
            <Stat value={`${autoVerifiedPct}%`} label="verified with zero extra rider or customer steps" />
            <Stat value={fmt(total)} label="statuses checked at the door" />
          </div>
        </div>
        <div className="rounded-xl bg-white/10 p-4 ring-1 ring-white/15">
          <div className="text-xs uppercase tracking-wide text-blue-100">Network projection</div>
          <div className="mt-1 font-display text-3xl font-semibold tabular-nums sm:text-4xl">{fmt(avoided)}<span className="ml-1 text-base font-normal text-blue-100">calls avoided / month</span></div>
          <label htmlFor="catch" className="mt-3 flex justify-between text-xs text-blue-100"><span>Share of wrong statuses DoorProof catches (assumption)</span><span className="font-semibold text-white">{catchRate}%</span></label>
          <input id="catch" type="range" min={10} max={95} step={5} value={catchRate} onChange={(e) => setCatchRate(Number(e.target.value))} className="mt-1 w-full accent-emerald-400" />
          <p className="mt-2 text-[11px] leading-relaxed text-blue-100">{fmt(MONTHLY_CALLS)} complaint calls a month × {WRONG_STATUS_SHARE * 100}% caused by wrong statuses = {fmt(wrongStatusCalls)}, times the catch rate you choose. Figures from the Blue Dart problem statement; the catch rate is an assumption, not a measured result.</p>
        </div>
      </div>
    </section>
  );
}
function Stat({ value, label }: { value: string; label: string }) {
  return <div className="flex flex-col justify-between rounded-xl bg-white/10 p-2.5 ring-1 ring-white/15 sm:p-4"><div className="font-display text-2xl font-semibold tabular-nums sm:text-4xl">{value}</div><div className="mt-2 text-[11px] leading-snug text-blue-100 sm:text-xs">{label}</div></div>;
}
