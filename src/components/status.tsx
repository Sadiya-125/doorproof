import { Badge, type Tone } from "@/components/ui/badge";
export const decisionTone = (d: string): Tone => (d === "GREEN" ? "green" : d === "AMBER" ? "amber" : d === "RED" ? "red" : "slate");
export function DecisionBadge({ d }: { d: string }) {
  return <Badge tone={decisionTone(d)}><span className={`size-1.5 rounded-full ${d === "GREEN" ? "bg-emerald-500" : d === "AMBER" ? "bg-amber-500" : "bg-red-500"}`} />{d}</Badge>;
}
const statusTone: Record<string, Tone> = { DELIVERED: "green", UNDELIVERED: "slate", OUT_FOR_DELIVERY: "blue", RETURNED: "slate" };
export function StatusBadge({ s }: { s: string }) { return <Badge tone={statusTone[s] ?? "slate"}>{s.replaceAll("_", " ")}</Badge>; }
const vTone: Record<string, Tone> = { NONE: "slate", VERIFIED: "green", AWAITING_CONFIRMATION: "amber", HELD_FOR_INVESTIGATION: "red", REVERIFY_REQUIRED: "violet", CLAIM_REJECTED: "red" };
export function VerificationBadge({ s }: { s: string }) { return s === "NONE" ? <span className="text-xs text-slate-400">Not attempted</span> : <Badge tone={vTone[s] ?? "slate"}>{s.replaceAll("_", " ")}</Badge>; }
const invTone: Record<string, Tone> = { OPEN: "red", REVERIFY_REQUESTED: "violet", APPROVED: "green", REJECTED: "slate" };
export function InvBadge({ s }: { s: string }) { return <Badge tone={invTone[s] ?? "slate"}>{s.replaceAll("_", " ")}</Badge>; }
export function ClaimBadge({ c }: { c: string }) { return <Badge tone={c === "UNDELIVERED" ? "slate" : "blue"}>{c === "UNDELIVERED" ? "Undelivered claim" : "Delivered claim"}</Badge>; }
