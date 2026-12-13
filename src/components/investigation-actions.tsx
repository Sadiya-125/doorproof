"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, X, RotateCcw, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function InvestigationActions({ id }: { id: string }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const act = (action: "approve" | "reject" | "reverify") => start(async () => {
    setBusy(action); setMsg(null);
    const res = await fetch(`/api/investigations/${id}/action`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, note }) });
    const j = await res.json();
    setBusy(null);
    if (!res.ok) { setMsg({ ok: false, text: j.error ?? "Action failed" }); return; }
    setMsg({ ok: true, text: `Recorded. Shipment status: ${j.status}, verification: ${j.verificationState}.` });
    router.refresh();
  });
  return (
    <div className="space-y-3">
      <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Investigation note (recorded in TrustTrace)" aria-label="Investigation note" className="min-h-16 w-full rounded-md border border-slate-200 p-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-blue-500" />
      <div className="flex flex-wrap gap-2">
        <Button variant="green" disabled={pending} onClick={() => act("approve")}>{busy === "approve" ? <Loader2 className="animate-spin" /> : <Check />}Approve delivery</Button>
        <Button variant="red" disabled={pending} onClick={() => act("reject")}>{busy === "reject" ? <Loader2 className="animate-spin" /> : <X />}Reject claim</Button>
        <Button variant="outline" disabled={pending} onClick={() => act("reverify")}>{busy === "reverify" ? <Loader2 className="animate-spin" /> : <RotateCcw />}Request reverification</Button>
      </div>
      {msg ? <p role="status" className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</p> : null}
    </div>
  );
}
