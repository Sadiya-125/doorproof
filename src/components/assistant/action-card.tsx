"use client";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

const TITLES: Record<string, string> = {
  change_database: "Change the database",
  resolve_case: "Decide this case",
  record_customer_answer: "Record the customer's answer",
  send_doorstep_message: "Send the doorstep WhatsApp",
  request_customer_location: "Ask the customer for their location",
};
/** Tools that change something. They always show an ActionCard before they run. */
export const isAction = (name: string) => name in TITLES;
const LABELS: Record<string, string> = { shipment: "Shipment", decision: "Decision", note: "Reason", answer: "Answer", summary: "Change" };

/** What is about to happen, in full, with the two ways out. Used by chat and by voice. */
export function ActionCard({ name, input, onConfirm, onDecline, busy }: { name: string; input: Record<string, unknown>; onConfirm: () => void; onDecline: () => void; busy?: boolean }) {
  const { sql, ...rest } = input;
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50/60 p-3 text-sm">
      <div className="flex items-center gap-2 font-medium"><ShieldAlert className="size-4 text-amber-600" />{TITLES[name] ?? name}</div>
      <dl className="mt-2 space-y-1">
        {Object.entries(rest).map(([k, v]) => <div key={k} className="flex gap-2"><dt className="w-20 shrink-0 text-xs leading-5 text-slate-500">{LABELS[k] ?? k}</dt><dd className="min-w-0 break-words text-slate-800">{String(v)}</dd></div>)}
      </dl>
      {typeof sql === "string" ? <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md bg-blue-950 p-2.5 font-mono text-xs text-blue-50">{sql}</pre> : null}
      <div className="mt-3 flex gap-2"><Button size="sm" disabled={busy} onClick={onConfirm}>Confirm</Button><Button size="sm" variant="outline" disabled={busy} onClick={onDecline}>Cancel</Button></div>
    </div>
  );
}
