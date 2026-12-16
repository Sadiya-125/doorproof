"use client";
import { useState } from "react";
import { Check, ChevronRight, Database, Loader2, TriangleAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { isAction } from "./action-card";

const LABEL: Record<string, string> = {
  ops_snapshot: "Checked current totals", list_exceptions: "Read the exceptions queue", shipment_brief: "Read the shipment file", rider_risk: "Scored rider risk",
  verify_ledger: "Re-hashed the ledger", query_database: "Queried the database", inspect_schema: "Read the schema", database_health: "Ran a database check", change_database: "Changed the database",
  resolve_case: "Decided the case", record_customer_answer: "Recorded the answer", send_doorstep_message: "Sent the doorstep message", request_customer_location: "Asked for the customer's location", my_deliveries: "Read open deliveries",
};
const VIA_NEON = new Set(["query_database", "inspect_schema", "database_health", "change_database"]);
export type ToolState = "running" | "done" | "error" | "declined";

const cell = (v: unknown) => (v === null || v === undefined ? "–" : typeof v === "object" ? JSON.stringify(v) : String(v));

function Rows({ rows }: { rows: Record<string, unknown>[] }) {
  const cols = Object.keys(rows[0]);
  return (
    <div className="max-h-64 overflow-auto rounded-md border border-slate-200">
      <table className="w-full text-left text-xs">
        <thead className="sticky top-0 bg-slate-50 text-slate-500"><tr>{cols.map((c) => <th key={c} className="whitespace-nowrap px-2.5 py-1.5 font-medium">{c.replace(/_/g, " ")}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c} className="max-w-56 truncate px-2.5 py-1.5 tabular-nums" title={cell(r[c])}>{cell(r[c])}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

/** One tool step: what was done, the exact SQL when there is any, and rows as a table. */
export function ToolResult({ name, state, input, output, error }: { name: string; state: ToolState; input: Record<string, unknown>; output?: unknown; error?: string }) {
  const [open, setOpen] = useState(false);
  const rows = (output as { rows?: unknown } | undefined)?.rows;
  const table = Array.isArray(rows) && rows.length > 0 && rows[0] && typeof rows[0] === "object" ? (rows as Record<string, unknown>[]) : null;
  const sql = typeof input.sql === "string" ? input.sql : null;
  const hasDetail = !!(sql || error);
  const Icon = state === "running" ? Loader2 : state === "error" ? TriangleAlert : state === "declined" ? X : VIA_NEON.has(name) ? Database : Check;
  const label = state === "running" && isAction(name) ? "Applying the change" : LABEL[name] ?? name;
  return (
    <div className="space-y-1.5 text-xs">
      <button type="button" disabled={!hasDetail} onClick={() => setOpen(!open)} aria-expanded={hasDetail ? open : undefined} className={cn("flex items-center gap-1.5 text-slate-500", hasDetail && "cursor-pointer hover:text-slate-800")}>
        <Icon className={cn("size-3.5", state === "running" && "animate-spin", state === "error" && "text-red-600")} />
        {state === "declined" ? "Cancelled, nothing changed" : `${label}${VIA_NEON.has(name) ? " via Neon MCP" : ""}${state === "error" ? ": failed" : ""}`}
        {hasDetail ? <ChevronRight className={cn("size-3 transition-transform", open && "rotate-90")} /> : null}
      </button>
      {open && sql ? <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md bg-blue-950 p-2.5 font-mono text-blue-50">{sql}</pre> : null}
      {open && error ? <p className="break-words rounded-md bg-red-50 px-2 py-1 text-red-700">{error}</p> : null}
      {table ? <>{typeof input.title === "string" ? <div className="font-medium text-slate-700">{input.title}</div> : null}<Rows rows={table} /></> : null}
    </div>
  );
}
