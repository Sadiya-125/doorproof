/* eslint-disable @typescript-eslint/no-explicit-any */
// Smoke test: boots embedded DB, seeds, runs the RED/AMBER/GREEN workflow and verifies the chain.
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { sql, eq, asc } from "drizzle-orm";
import * as schema from "../src/lib/db/schema";
import { DDL } from "../src/lib/db/ddl";
import { seed } from "../src/lib/db/seed";
import { submitAttempt, actOnInvestigation } from "../src/lib/services";
import { verifyChain } from "../src/lib/chain";
import { recordDoorstepReply, sendDoorstepPing } from "../src/lib/calls";
import { offsetM } from "../src/lib/geo";

async function main() {
  const db = drizzle(new PGlite(), { schema }) as any;
  for (const s of DDL) await db.execute(sql.raw(s));
  await seed(db);
  const counts = await db.execute(sql.raw(`select (select count(*) from shipments) s,(select count(*) from riders) r,(select count(*) from customers) c,(select count(*) from audit_events) a,(select count(*) from investigations) i`));
  console.log("counts", counts.rows[0]);
  const [target] = await db.select().from(schema.shipments).where(eq(schema.shipments.status, "OUT_FOR_DELIVERY")).orderBy(asc(schema.shipments.id)).limit(40).then((r: any[]) => r.slice(-1));
  const [cust] = await db.select().from(schema.customers).where(eq(schema.customers.id, target.customerId));
  const far = offsetM(cust.lat, cust.lng, 1800);
  const red = await submitAttempt(db, { shipmentId: target.id, lat: far.lat, lng: far.lng, otp: null, photoData: "x", photoHash: "h", actor: "test" });
  console.log("RED", red.risk.score, red.risk.decision, red.distanceM, red.statusBefore, "->", red.statusAfter, red.investigationId);
  if (red.risk.decision !== "RED" || red.statusAfter !== "OUT_FOR_DELIVERY") throw new Error("RED workflow failed");
  const act = await actOnInvestigation(db, red.investigationId!, "reverify", "test", "sup");
  console.log("reverify", act);
  const near = offsetM(cust.lat, cust.lng, 300);
  const amber = await submitAttempt(db, { shipmentId: target.id, lat: near.lat, lng: near.lng, otp: null, photoData: "x", actor: "test", at: new Date(Date.now() + 600000) });
  console.log("AMBER", amber.risk.score, amber.risk.decision);
  const door = offsetM(cust.lat, cust.lng, 10);
  const green = await submitAttempt(db, { shipmentId: target.id, lat: door.lat, lng: door.lng, otp: target.otp, photoData: "x", actor: "test", at: new Date(Date.now() + 1200000) });
  console.log("GREEN", green.risk.score, green.risk.decision, green.statusAfter);
  // UNDELIVERED claims: doorstep WhatsApp validation.
  const open = await db.select().from(schema.shipments).where(eq(schema.shipments.status, "OUT_FOR_DELIVERY")).orderBy(asc(schema.shipments.id));
  const u1 = open[open.length - 1], u2 = open[open.length - 2];
  const [c1] = await db.select().from(schema.customers).where(eq(schema.customers.id, u1.customerId));
  const d1 = offsetM(c1.lat, c1.lng, 20);
  const noCall = await submitAttempt(db, { claimType: "UNDELIVERED", undeliveredReason: "Customer not available", shipmentId: u1.id, lat: d1.lat, lng: d1.lng, actor: "test", at: new Date(Date.now() + 1800000) });
  console.log("UNDELIVERED no call", noCall.risk.score, noCall.risk.decision, noCall.statusAfter);
  if (noCall.risk.decision === "GREEN") throw new Error("Undelivered without call must not be GREEN");
  await sendDoorstepPing(db, { shipmentId: u1.id, actor: "test", historical: true, at: new Date(Date.now() + 2400000) });
  const ok = await submitAttempt(db, { claimType: "UNDELIVERED", undeliveredReason: "Customer not available", proofType: "photo", photoData: "x", shipmentId: u1.id, lat: d1.lat, lng: d1.lng, actor: "test", at: new Date(Date.now() + 2700000) });
  console.log("UNDELIVERED genuine", ok.risk.score, ok.risk.decision, ok.statusAfter);
  if (ok.risk.decision !== "GREEN" || ok.statusAfter !== "UNDELIVERED") throw new Error("Genuine undelivered should be GREEN");
  const [c2] = await db.select().from(schema.customers).where(eq(schema.customers.id, u2.customerId));
  const d2 = offsetM(c2.lat, c2.lng, 20);
  const p2 = await sendDoorstepPing(db, { shipmentId: u2.id, actor: "test", historical: true, at: new Date(Date.now() + 3000000) });
  await recordDoorstepReply(db, p2.id, "test:customer");
  const ans = await submitAttempt(db, { claimType: "UNDELIVERED", undeliveredReason: "Customer not available", shipmentId: u2.id, lat: d2.lat, lng: d2.lng, actor: "test", at: new Date(Date.now() + 3300000) });
  console.log("UNDELIVERED customer replied", ans.risk.score, ans.risk.decision);
  const rows = await db.select().from(schema.auditEvents);
  console.log("chain", verifyChain(rows).valid, rows.length);
  await db.execute(sql.raw(`update audit_events set payload = jsonb_set(payload, '{riskScore}', '5') where seq = 3`));
  const v2 = verifyChain(await db.select().from(schema.auditEvents));
  console.log("after tamper", v2.valid, v2.firstBrokenSeq);
}
main().catch((e) => { console.error(e); process.exit(1); });
