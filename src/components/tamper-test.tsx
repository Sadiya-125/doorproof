"use client";
import { useEffect, useRef, useState } from "react";
import { Database, FlaskConical, Loader2, ShieldCheck, ShieldX, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";

type Phase = "idle" | "typing" | "edited" | "checking" | "tampered" | "restoring";
interface Ev { seq: number; shipmentId: string | null; payload: Record<string, unknown>; hash: string }
interface TamperResult { storedHash: string; recomputedHash: string }

const show = (v: unknown) => (v === undefined || v === null || v === "" ? "none" : String(v).replaceAll("_", " "));

/**
 * Insider-edit test, shown as it would happen: someone opens the database, rewrites a held status as a
 * GREEN delivery, and DoorProof's integrity check catches it because the record no longer matches its hash.
 */
export function TamperTest({ ev, onChanged }: { ev: Ev; onChanged: () => Promise<void> }) {
  const original = (ev.payload.__original as Record<string, unknown> | undefined) ?? null;
  const before = original ?? ev.payload;
  const [phase, setPhase] = useState<Phase>(original ? "tampered" : "idle");
  const [typed, setTyped] = useState(0);
  const [hashes, setHashes] = useState<TamperResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const sql = `UPDATE audit_events\n   SET payload = payload\n     || '{"decision":"GREEN","riskScore":4,"statusAfter":"DELIVERED"}'\n WHERE seq = ${ev.seq};`;
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  async function call(restore: boolean) {
    const r = await fetch("/api/trusttrace/tamper", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seq: ev.seq, restore }) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error ?? "Request failed");
    return j as TamperResult;
  }

  async function run() {
    setErr(null); setTyped(0); setPhase("typing");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    await new Promise<void>((done) => {
      if (reduce) { setTyped(sql.length); return done(); }
      let i = 0;
      timer.current = setInterval(() => { i += 3; setTyped(Math.min(i, sql.length)); if (i >= sql.length) { clearInterval(timer.current!); done(); } }, 16);
    });
    try {
      const res = await call(false);
      setHashes(res); setPhase("edited");
      await new Promise((r) => setTimeout(r, reduce ? 0 : 1400));
      setPhase("checking");
      await onChanged();
      await new Promise((r) => setTimeout(r, reduce ? 0 : 700));
      setPhase("tampered");
    } catch (e) { setErr((e as Error).message); setPhase("idle"); }
  }

  async function restore() {
    setErr(null); setPhase("restoring");
    try { await call(true); await onChanged(); setHashes(null); setTyped(0); setPhase("idle"); }
    catch (e) { setErr((e as Error).message); setPhase("tampered"); }
  }

  const forged = phase === "edited" || phase === "checking" || phase === "tampered";
  const rows: [string, unknown, unknown][] = [
    ["Decision", before.decision, "GREEN"],
    ["Risk score", before.riskScore, 4],
    ["Tracking status", before.statusAfter, "DELIVERED"],
  ];

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-900"><FlaskConical className="size-4 text-amber-600" />Insider edit test</div>
        {phase === "idle" || phase === "typing"
          ? <Button size="sm" variant="red" disabled={phase === "typing"} onClick={run}>{phase === "typing" ? <Loader2 className="animate-spin" /> : <Database />}Edit this record in the database</Button>
          : <Button size="sm" variant="outline" disabled={phase !== "tampered"} onClick={restore}>{phase === "restoring" ? <Loader2 className="animate-spin" /> : <Undo2 />}Restore original</Button>}
      </div>

      <div className="grid gap-0 md:grid-cols-2">
        {/* What the insider types */}
        <div className="bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-emerald-300">
          <div className="mb-2 text-[10px] uppercase tracking-wider text-slate-500">psql · production database</div>
          {phase === "idle" && !original
            ? <p className="text-slate-500">Someone with database access tries to turn a held status into a delivery, without going through DoorProof.</p>
            : <pre className="whitespace-pre-wrap break-words">{(original && phase === "tampered" && !typed ? sql : sql.slice(0, typed))}{phase === "typing" ? <span className="dp-caret">▌</span> : null}</pre>}
          {forged ? <p className="mt-2 text-slate-400">UPDATE 1</p> : null}
        </div>

        {/* The stored record as anyone reading the table would see it */}
        <div className="relative p-4">
          <div className="mb-2 text-[10px] uppercase tracking-wider text-slate-500">Stored record #{ev.seq}{ev.shipmentId ? ` · ${ev.shipmentId}` : ""}</div>
          <dl className="space-y-1.5 text-sm">
            {rows.map(([k, was, now]) => (
              <div key={k} className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">{k}</dt>
                <dd className="text-right font-medium">
                  {forged ? <><span className="mr-2 text-slate-400 line-through">{show(was)}</span><span className="dp-forge rounded px-1 text-slate-900">{show(now)}</span></> : <span>{show(was)}</span>}
                </dd>
              </div>
            ))}
          </dl>
          {phase === "tampered" ? (
            <div aria-hidden className="dp-stamp pointer-events-none absolute bottom-3 right-4 rounded-md border-4 border-red-600 px-3 py-1 font-display text-2xl font-bold uppercase tracking-widest text-red-600/90">Tampered</div>
          ) : null}
        </div>
      </div>

      {/* What DoorProof sees */}
      <div className={`border-t px-4 py-3 text-sm ${phase === "tampered" ? "border-red-200 bg-red-50" : phase === "checking" ? "border-slate-200 bg-slate-50" : "border-slate-200 bg-white"}`} aria-live="polite">
        {phase === "checking" ? <span className="flex items-center gap-2 text-slate-700"><Loader2 className="size-4 animate-spin" />Re-hashing every record in the chain…</span>
          : phase === "tampered" ? (
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-medium text-red-700"><ShieldX className="size-4" />Integrity check failed at record #{ev.seq}. The tracking status was not changed.</div>
              {hashes ? <div className="grid gap-x-3 font-mono text-[11px] sm:grid-cols-[auto_1fr]"><span className="text-slate-500">hash when written</span><span className="break-all text-emerald-700">{hashes.storedHash}</span><span className="text-slate-500">hash of record now</span><span className="break-all text-red-700">{hashes.recomputedHash}</span></div> : null}
            </div>)
          : phase === "edited" ? <span className="text-amber-800">The record now says GREEN. Checking it against the hash written when it was created…</span>
          : <span className="flex items-center gap-2 text-slate-600"><ShieldCheck className="size-4 text-emerald-600" />Every record carries a SHA-256 hash of its contents and of the record before it. Any edit outside DoorProof breaks that link.</span>}
        {err ? <p role="alert" className="mt-1 text-red-700">{err}</p> : null}
      </div>
    </div>
  );
}
