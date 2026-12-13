"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
export function CustomerReply({ id, live = false }: { id: string; live?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const send = (response: "CONFIRMED" | "DENIED") => start(async () => {
    setErr(null);
    const res = await fetch(`/api/verifications/${id}/customer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ response }) });
    if (!res.ok) { setErr((await res.json()).error ?? "Failed"); return; }
    router.refresh();
  });
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-slate-500">{live ? "Record reply manually:" : "Simulated WhatsApp reply:"}</span>
      <Button size="sm" variant="green" disabled={pending} onClick={() => send("CONFIRMED")}>Customer: YES</Button>
      <Button size="sm" variant="red" disabled={pending} onClick={() => send("DENIED")}>Customer: NO</Button>
      {err ? <span role="alert" className="text-xs text-red-700">{err}</span> : null}
    </div>
  );
}
