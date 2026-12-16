import "server-only";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Role } from "../auth";
import { sendDoorstepPing } from "../calls";
import { requestLocation } from "../customer-location";
import { verifyChain } from "../chain";
import { activityByDay, loadCore, loadShipmentDetail } from "../data";
import { getDb } from "../db";
import { auditEvents, customers, investigations, shipments, verificationResults } from "../db/schema";
import { appendEvent } from "../ledger";
import { riderRisk } from "../predictive";
import { actOnInvestigation, recordCustomerResponse } from "../services";
import { neonMcp, neonMcpEnabled } from "./neon-mcp";

export interface Caller { actor: string; name: string; role: Role; dbWrite: boolean; channel: "chat" | "voice" }

interface ToolDef<S extends z.ZodObject = z.ZodObject> {
  description: string;
  input: S;
  roles: Role[];
  /** Changes something. The person must confirm on screen before it runs, in chat and in voice. */
  confirm?: boolean;
  available?: (c: Caller) => boolean;
  run: (c: Caller, input: z.infer<S>) => Promise<unknown>;
}
const define = <S extends z.ZodObject>(t: ToolDef<S>) => t as unknown as ToolDef;

const STAFF: Role[] = ["admin", "supervisor"];
const ref = z.string().min(3).max(40).describe("Shipment ID (SHP-1004), AWB (BD70412411IN), or the last 4 or more digits of either");

/** Finds one shipment from an ID, an AWB or trailing digits, as people say them aloud. */
async function findShipment(input: string) {
  const db = await getDb();
  const rows = await db.select({ id: shipments.id, awb: shipments.awb }).from(shipments);
  const clean = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const exact = rows.filter((r) => r.id.replace("-", "") === clean || r.awb === clean);
  const digits = clean.replace(/\D/g, "");
  const hits = exact.length ? exact : digits.length >= 3 ? rows.filter((r) => r.id.replace(/\D/g, "") === digits || r.awb.replace(/\D/g, "").endsWith(digits)) : [];
  if (!hits.length) throw new Error(`No shipment matches "${input}"`);
  if (hits.length > 1) throw new Error(`Several shipments match "${input}": ${hits.slice(0, 5).map((h) => `${h.id} (${h.awb})`).join(", ")}. Ask which one.`);
  return hits[0];
}

const OPEN = ["OPEN", "REVERIFY_REQUESTED"];

export const TOOLS: Record<string, ToolDef> = {
  ops_snapshot: define({
    description: "Current totals: shipments by status, decisions, open cases, pending customer replies, and the last 7 days.",
    input: z.object({}), roles: STAFF,
    run: async () => {
      const d = await loadCore();
      const tally = (xs: string[]) => xs.reduce<Record<string, number>>((m, x) => ({ ...m, [x]: (m[x] ?? 0) + 1 }), {});
      return {
        shipments: d.shipments.length, byStatus: tally(d.shipments.map((s) => s.status)), byVerificationState: tally(d.shipments.map((s) => s.verificationState)),
        decisions: tally(d.verifications.map((v) => v.decision)),
        openCases: d.investigations.filter((i) => OPEN.includes(i.status)).length,
        awaitingCustomerReply: d.verifications.filter((v) => v.customerConfirmation === "PENDING").length,
        last7Days: activityByDay(d.verifications),
      };
    },
  }),
  list_exceptions: define({
    description: "The exceptions queue, highest risk first: held cases that need a supervisor, and checks waiting for a customer's reply.",
    input: z.object({ limit: z.number().int().min(1).max(25).default(10) }), roles: STAFF,
    run: async (_c, { limit }) => {
      const d = await loadCore();
      const ship = new Map(d.shipments.map((s) => [s.id, s])), cust = new Map(d.customers.map((c) => [c.id, c.name])), rid = new Map(d.riders.map((r) => [r.id, r.name]));
      const ver = new Map(d.verifications.map((v) => [v.id, v])), att = new Map(d.attempts.map((a) => [a.id, a]));
      const row = (shipmentId: string, verificationId: string) => {
        const s = ship.get(shipmentId)!, v = ver.get(verificationId), a = v && att.get(v.attemptId);
        return { shipment: s.id, awb: s.awb, item: s.description, valueInr: s.valueInr, customer: cust.get(s.customerId), rider: rid.get(s.riderId), hub: s.hub, riderClaimed: a?.claimedStatus, metresFromAddress: a?.distanceM, metresFromCustomer: a?.customerDistanceM, riskScore: v?.riskScore, reasons: v?.reasons };
      };
      const cases = d.investigations.filter((i) => OPEN.includes(i.status)).sort((a, b) => b.riskScore - a.riskScore);
      const waiting = d.verifications.filter((v) => v.customerConfirmation === "PENDING");
      return {
        openCases: cases.length, awaitingCustomerReply: waiting.length,
        cases: cases.slice(0, limit).map((i) => ({ ...row(i.shipmentId, i.verificationId), caseStatus: i.status, caseUrl: `/investigations/${i.id}` })),
        waiting: waiting.slice(0, limit).map((v) => row(v.shipmentId, v.id)),
      };
    },
  }),
  shipment_brief: define({
    description: "Everything DoorProof knows about one shipment: status, customer, rider, latest evidence, checks, reasons, case and timeline. Never includes the OTP.",
    input: z.object({ shipment: ref }), roles: ["admin", "supervisor", "rider"],
    run: async (c, { shipment }) => {
      const d = (await loadShipmentDetail((await findShipment(shipment)).id))!;
      const staff = c.role !== "rider";
      const a = d.attempts[0], v = d.verifications[0], i = d.investigations[0];
      return {
        id: d.shipment.id, awb: d.shipment.awb, url: staff ? `/shipments/${d.shipment.id}` : `/rider?shipment=${d.shipment.id}`, item: d.shipment.description, valueInr: d.shipment.valueInr, hub: d.shipment.hub,
        officialStatus: d.shipment.status, verificationState: d.shipment.verificationState,
        customer: { name: d.customer.name, address: d.customer.address, ...(staff ? { pastDisputes: d.customer.disputes } : {}) }, rider: { id: d.rider.id, name: d.rider.name },
        attempts: d.attempts.length,
        latestAttempt: a ? { claimed: a.claimedStatus, undeliveredReason: a.undeliveredReason, metresFromAddress: a.distanceM, metresFromCustomer: a.customerDistanceM, locationSource: a.locationSource, otpCorrect: a.otpValid, photo: !!a.photoRef, signature: !!a.signatureRef, at: a.createdAt } : null,
        latestCheck: v ? { decision: v.decision, riskScore: v.riskScore, reasons: v.reasons, nextAction: v.nextAction, customerReply: v.customerConfirmation } : null,
        case: i ? { status: i.status, ...(staff ? { note: i.resolution, url: `/investigations/${i.id}` } : {}) } : null,
        doorstepMessages: d.calls.map((c) => ({ outcome: c.outcome, at: c.createdAt })),
        timeline: d.events.slice(-8).map((e) => ({ event: e.eventType, at: e.createdAt })),
      };
    },
  }),
  rider_risk: define({
    description: "Rider risk ranking from DoorProof's weighted rule model, with the contributing factors. Not a trained ML model. Optionally filter by rider name or ID.",
    input: z.object({ rider: z.string().max(60).optional() }), roles: STAFF,
    run: async (_c, { rider }) => {
      const all = riderRisk(await loadCore());
      const q = rider?.toLowerCase();
      const rows = q ? all.filter((r) => r.name.toLowerCase().includes(q) || r.id.toLowerCase() === q) : all;
      return rows.map((r) => ({ id: r.id, name: r.name, hub: r.hub, score: r.score, band: r.band, attempts: r.attempts, factors: r.factors.filter((f) => f.points > 0).map((f) => `${f.label}: ${f.points}/${f.max} (${f.detail})`) }));
    },
  }),
  verify_ledger: define({
    description: "Re-hashes the whole TrustTrace ledger and reports whether any record was altered.",
    input: z.object({}), roles: STAFF,
    run: async () => verifyChain(await (await getDb()).select().from(auditEvents).orderBy(asc(auditEvents.seq))),
  }),

  // ---- Neon MCP ----
  query_database: define({
    description: "Run one read-only PostgreSQL query through Neon MCP. Use it for any question the other tools do not answer directly. At most 100 rows come back. The results are shown to the user as a table.",
    input: z.object({ sql: z.string().min(6).max(6000).describe("One SELECT or WITH statement"), title: z.string().max(80).describe("Short heading for the result table") }),
    roles: STAFF, available: () => neonMcpEnabled,
    run: async (_c, { sql }) => ({ rows: await neonMcp("read", "run_sql", { sql }) }),
  }),
  inspect_schema: define({
    description: "List the database tables, or one table's columns, indexes and constraints, through Neon MCP.",
    input: z.object({ table: z.string().regex(/^[\w.]+$/).max(80).optional() }),
    roles: STAFF, available: () => neonMcpEnabled,
    run: async (_c, { table }) => (table ? neonMcp("read", "describe_table_schema", { table_name: table }) : neonMcp("read", "get_database_tables")),
  }),
  database_health: define({
    description: "Run one database diagnostic through Neon MCP, such as table sizes, unused indexes, sequential scans, long-running queries or locks.",
    input: z.object({ check: z.enum(["table-sizes", "index-sizes", "unused-indexes", "seq-scans", "long-running-queries", "locks", "vacuum-stats", "bloat"]) }),
    roles: ["admin"], available: () => neonMcpEnabled,
    run: async (_c, { check }) => neonMcp("admin", "inspect_database", { check, limit: 25 }),
  }),
  change_database: define({
    description: "Change data through Neon MCP with one SQL statement. Can insert, update or delete riders and customers; add or remove shipments; change a shipment's rider, customer, hub, description or value; and create new tables or views. Cannot change official status, evidence, cases, messages or the ledger. Query the affected rows first.",
    input: z.object({ sql: z.string().min(6).max(6000).describe("One statement. Add RETURNING so the result shows what changed."), summary: z.string().min(5).max(300).describe("Plain-language description of the change and how many rows it affects") }),
    roles: ["admin"], confirm: true, available: (c) => neonMcpEnabled && c.dbWrite,
    run: async (c, { sql, summary }) => {
      const rows = await neonMcp("write", "run_sql", { sql });
      // Every change made this way is itself recorded in the tamper-evident ledger.
      const ev = await appendEvent(await getDb(), { eventType: "ASSISTANT_DB_CHANGE", shipmentId: null, actor: c.actor, data: { summary, sql, channel: c.channel, rowsReturned: Array.isArray(rows) ? rows.length : null } });
      return { done: true, rows, ledgerEvent: ev.seq };
    },
  }),

  // ---- DoorProof actions: these go through the same services as the buttons ----
  resolve_case: define({
    description: "Decide an open case. approve saves the rider's claimed status as official; reject refuses it; reverify sends the rider back for fresh proof.",
    input: z.object({ shipment: ref, decision: z.enum(["approve", "reject", "reverify"]), note: z.string().min(3).max(500).describe("Reason, kept in the ledger") }),
    roles: STAFF, confirm: true,
    run: async (c, { shipment, decision, note }) => {
      const db = await getDb(), s = await findShipment(shipment);
      const [inv] = (await db.select().from(investigations).where(eq(investigations.shipmentId, s.id)).orderBy(desc(investigations.createdAt))).filter((i) => OPEN.includes(i.status));
      if (!inv) throw new Error(`${s.id} has no open case`);
      return { shipment: s.id, ...(await actOnInvestigation(db, inv.id, decision, note, c.actor)) };
    },
  }),
  record_customer_answer: define({
    description: "Record a customer's answer to a pending check when staff heard it directly, for example by phone. confirmed means the customer agrees with the rider's claim; denied opens a case.",
    input: z.object({ shipment: ref, answer: z.enum(["confirmed", "denied"]) }), roles: STAFF, confirm: true,
    run: async (c, { shipment, answer }) => {
      const db = await getDb(), s = await findShipment(shipment);
      const [v] = (await db.select().from(verificationResults).where(eq(verificationResults.shipmentId, s.id)).orderBy(desc(verificationResults.createdAt))).filter((x) => x.customerConfirmation === "PENDING");
      if (!v) throw new Error(`${s.id} is not waiting for a customer reply`);
      return { shipment: s.id, ...(await recordCustomerResponse(db, v.id, answer === "confirmed" ? "CONFIRMED" : "DENIED", `${c.actor} (recorded the customer's answer)`, "staff")) };
    },
  }),
  send_doorstep_message: define({
    description: "Send the customer the 'your delivery partner is at your door' WhatsApp. Required before an Undelivered status.",
    input: z.object({ shipment: ref }), roles: ["rider", "admin"], confirm: true,
    run: async (c, { shipment }) => {
      const db = await getDb(), s = await findShipment(shipment);
      const [row] = await db.select({ status: shipments.status }).from(shipments).where(eq(shipments.id, s.id));
      if (row.status !== "OUT_FOR_DELIVERY") throw new Error(`${s.id} is not out for delivery`);
      const r = await sendDoorstepPing(db, { shipmentId: s.id, actor: c.actor });
      return { shipment: s.id, outcome: r.outcome, mode: r.mode, waitSeconds: 60 };
    },
  }),
  request_customer_location: define({
    description: "Ask the customer on WhatsApp to share where they are, so the rider can deliver to them away from the address.",
    input: z.object({ shipment: ref }), roles: ["rider", "admin"], confirm: true,
    run: async (c, { shipment }) => {
      const s = await findShipment(shipment);
      const r = await requestLocation(await getDb(), { shipmentId: s.id, actor: c.actor });
      return { shipment: s.id, mode: r.mode, outcome: /failed|undelivered/i.test(r.status) ? "failed" : "sent" };
    },
  }),
  my_deliveries: define({
    description: "Shipments still out for delivery, optionally for one rider by name or ID, with address and what is blocking each.",
    input: z.object({ rider: z.string().max(60).optional() }), roles: ["rider", "admin", "supervisor"],
    run: async (_c, { rider }) => {
      const db = await getDb(), d = await loadCore(), q = rider?.toLowerCase();
      const riders = new Map(d.riders.filter((r) => !q || r.name.toLowerCase().includes(q) || r.id.toLowerCase() === q).map((r) => [r.id, r.name]));
      const open = d.shipments.filter((s) => s.status === "OUT_FOR_DELIVERY" && riders.has(s.riderId));
      const cust = open.length ? await db.select().from(customers).where(inArray(customers.id, open.map((s) => s.customerId))) : [];
      const byId = new Map(cust.map((c) => [c.id, c]));
      return { total: open.length, shipments: open.slice(0, 15).map((s) => ({ id: s.id, awb: s.awb, rider: riders.get(s.riderId), item: s.description, customer: byId.get(s.customerId)?.name, address: byId.get(s.customerId)?.address, verificationState: s.verificationState })) };
    },
  }),
};

export const toolsFor = (c: Caller) => Object.entries(TOOLS).filter(([, t]) => t.roles.includes(c.role) && (t.available?.(c) ?? true));

/** Runs a tool by name for a caller, re-checking access and validating input. Used by voice and by on-screen confirmations. */
export async function runTool(c: Caller, name: string, input: unknown): Promise<unknown> {
  const t = Object.fromEntries(toolsFor(c))[name];
  if (!t) throw new Error(`"${name}" is not available to your role`);
  return t.run(c, t.input.parse(input));
}

/** Keeps very large results from flooding the model's context. */
export function clip(value: unknown, max: number): unknown {
  const text = JSON.stringify(value);
  return text.length <= max ? value : { truncated: true, note: "Result too large. Narrow the query or aggregate.", preview: text.slice(0, max) };
}
