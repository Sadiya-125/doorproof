"use client";
import { useCallback, useEffect, useState } from "react";
import { Loader2, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

/** What the rider's app knows about where the customer is. Mirrors SharedLocation on the server. */
export interface CustomerLocation { lat: number; lng: number; accuracyM: number | null; source: "device" | "whatsapp" | "simulated"; sharedAt: string; ageSec: number; problem: "old" | "coarse" | null }

/** Follows the customer's shared location for one shipment. */
export function useCustomerLocation(shipmentId: string) {
  // Tied to its shipment, so switching shipments never shows the previous customer's position.
  const [state, setState] = useState<{ id: string; location: CustomerLocation | null }>({ id: "", location: null });
  const location = state.id === shipmentId ? state.location : null;
  const refresh = useCallback(async () => {
    if (!shipmentId) return;
    const r = await fetch(`/api/customer-location/${shipmentId}`).catch(() => null);
    if (r?.ok) setState({ id: shipmentId, location: ((await r.json()) as { location: CustomerLocation | null }).location });
  }, [shipmentId]);
  useEffect(() => {
    const first = setTimeout(() => void refresh(), 0);
    const t = setInterval(() => { if (!document.hidden) void refresh(); }, 6000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [refresh]);
  return { location, refresh };
}

const age = (s: number) => (s < 60 ? "just now" : `${Math.round(s / 60)} min ago`);
/** One line under "With the customer": where the position comes from, or why it cannot be used. */
export function customerNote(l: CustomerLocation | null, riderSource: "device" | "simulated" | null): string {
  if (!l) return "Wherever they are, once they share it";
  if (l.source === "simulated" && riderSource === "device") return "Simulated customer location. It does not count with your real GPS.";
  const from = l.source === "simulated" ? "Simulated customer location" : l.source === "whatsapp" ? `WhatsApp pin, ${age(l.ageSec)}` : `Live location, ${age(l.ageSec)}${l.accuracyM !== null ? `, ±${l.accuracyM} m` : ""}`;
  return l.problem === "old" ? `${from}. Too old to use, ask again.` : l.problem === "coarse" ? `${from}. Not precise enough to use.` : from;
}

/** Asks the customer to share where they are, on WhatsApp. */
export function AskCustomer({ shipmentId, shared, disabled, onChange }: { shipmentId: string; shared: CustomerLocation | null; disabled: boolean; onChange: () => void }) {
  const [busy, setBusy] = useState<"request" | "simulate" | null>(null);
  const [note, setNote] = useState<{ text: string; link?: string; bad?: boolean } | null>(null);
  async function act(action: "request" | "simulate") {
    setBusy(action); setNote(null);
    const r = await fetch(`/api/customer-location/${shipmentId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }).catch(() => null);
    const j = (r ? await r.json().catch(() => ({})) : {}) as { error?: string; problem?: string | null; simulatedLink?: string | null; mode?: string };
    setBusy(null);
    if (!r?.ok) { setNote({ text: j.error ?? "That did not go through. Please try again.", bad: true }); return; }
    if (action === "request") setNote(j.problem ? { text: j.problem, bad: true } : j.mode === "live" ? { text: "Asked on WhatsApp. Their distance appears here when they share." } : { text: "WhatsApp is not connected, so nothing was sent.", link: j.simulatedLink ?? undefined });
    onChange();
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" disabled={disabled || !!busy} onClick={() => void act("request")}>{busy === "request" ? <Loader2 className="animate-spin" /> : <MessageCircle />}{shared ? "Ask again" : "Ask for their location"}</Button>
        {!shared || shared.source === "simulated" || shared.problem === "old" ? <Button size="sm" variant="outline" disabled={disabled || !!busy} onClick={() => void act("simulate")}>{busy === "simulate" ? <Loader2 className="animate-spin" /> : null}Simulate</Button> : null}
      </div>
      {note && (note.bad || !shared || shared.problem) ? <p role="status" className={`text-xs ${note.bad ? "text-red-700" : "text-slate-600"}`}>{note.text}{note.link ? <> <a href={note.link} target="_blank" rel="noreferrer" className="font-medium text-blue-700 underline">Open the customer&apos;s link</a></> : null}</p> : null}
    </div>
  );
}
