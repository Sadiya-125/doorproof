/* eslint-disable @typescript-eslint/no-explicit-any */
// Smoke test: boots embedded DB, seeds, runs the RED/AMBER/GREEN workflow and verifies the chain.
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { sql, eq, asc } from "drizzle-orm";
import * as schema from "../src/lib/db/schema";
import { DDL } from "../src/lib/db/ddl";
import { seed } from "../src/lib/db/seed";
import { submitAttempt, actOnInvestigation, issueOtp } from "../src/lib/services";
import { verifyChain } from "../src/lib/chain";
import { recordDoorstepReply, sendDoorstepPing } from "../src/lib/calls";
import { offsetM } from "../src/lib/geo";
import { addFragment, turnText, type Turn } from "../src/lib/transcript";
import { saveLocation } from "../src/lib/customer-location";

async function main() {
  const db = drizzle(new PGlite(), { schema }) as any;
  for (const s of DDL) await db.execute(sql.raw(s));
  await seed(db);
  const counts = await db.execute(sql.raw(`select (select count(*) from shipments) s,(select count(*) from riders) r,(select count(*) from customers) c,(select count(*) from audit_events) a,(select count(*) from investigations) i`));
  console.log("counts", counts.rows[0]);
  const [target] = await db.select().from(schema.shipments).where(eq(schema.shipments.status, "OUT_FOR_DELIVERY")).orderBy(asc(schema.shipments.id)).limit(40).then((r: any[]) => r.slice(-1));
  const [cust] = await db.select().from(schema.customers).where(eq(schema.customers.id, target.customerId));
  const far = offsetM(cust.lat, cust.lng, 1800);
  const red = await submitAttempt(db, { shipmentId: target.id, lat: far.lat, lng: far.lng, otp: null, photoData: "x", photoHash: "h", actor: "test", actorLabel: "Tester" });
  console.log("RED", red.risk.score, red.risk.decision, red.distanceM, red.statusBefore, "->", red.statusAfter, red.investigationId);
  if (red.risk.decision !== "RED" || red.statusAfter !== "OUT_FOR_DELIVERY") throw new Error("RED workflow failed");
  const act = await actOnInvestigation(db, red.investigationId!, "reverify", "test", "sup");
  console.log("reverify", act);
  const near = offsetM(cust.lat, cust.lng, 300);
  const amber = await submitAttempt(db, { shipmentId: target.id, lat: near.lat, lng: near.lng, otp: null, photoData: "x", actor: "test", actorLabel: "Tester", at: new Date(Date.now() + 600000) });
  console.log("AMBER", amber.risk.score, amber.risk.decision);
  const door = offsetM(cust.lat, cust.lng, 10);
  let refused = false;
  await issueOtp(db, { shipmentId: target.id, lat: near.lat, lng: near.lng, locationSource: "simulated", actor: "test", forceSimulated: true }).catch((e: Error) => { refused = true; console.log("OTP outside geofence refused:", e.message); });
  if (!refused) throw new Error("OTP must not be issued outside the geofence");
  const stale = await issueOtp(db, { shipmentId: target.id, lat: door.lat, lng: door.lng, locationSource: "simulated", actor: "test", forceSimulated: true, at: new Date(Date.now() + 300000) });
  const expired = await submitAttempt(db, { shipmentId: target.id, lat: door.lat, lng: door.lng, otp: stale.otp, photoData: "x", signatureData: "data:image/png;base64,x", actor: "test", actorLabel: "Tester", at: new Date(Date.now() + 1000000) });
  console.log("EXPIRED OTP", expired.risk.score, expired.risk.decision);
  if (expired.risk.decision === "GREEN") throw new Error("Expired OTP must not be GREEN");
  const fresh = await issueOtp(db, { shipmentId: target.id, lat: door.lat, lng: door.lng, locationSource: "device", accuracyM: 12, fixAt: Date.now() + 1150000, actor: "test", forceSimulated: true, at: new Date(Date.now() + 1160000) });
  const green = await submitAttempt(db, { shipmentId: target.id, lat: door.lat, lng: door.lng, locationSource: "device", accuracyM: 12, fixAt: Date.now() + 1190000, otp: fresh.otp, photoData: "x", signatureData: "data:image/png;base64,x", actor: "test", actorLabel: "Tester", at: new Date(Date.now() + 1200000) });
  console.log("GREEN", green.risk.score, green.risk.decision, green.statusAfter);
  if (green.risk.decision !== "GREEN") throw new Error("Doorstep delivery with fresh OTP should be GREEN: " + green.risk.reasons.join("; "));
  // UNDELIVERED claims: doorstep WhatsApp validation.
  const open = await db.select().from(schema.shipments).where(eq(schema.shipments.status, "OUT_FOR_DELIVERY")).orderBy(asc(schema.shipments.id));
  const u1 = open[open.length - 1], u2 = open[open.length - 2];
  const [c1] = await db.select().from(schema.customers).where(eq(schema.customers.id, u1.customerId));
  const d1 = offsetM(c1.lat, c1.lng, 20);
  const noCall = await submitAttempt(db, { claimType: "UNDELIVERED", undeliveredReason: "Customer not available", shipmentId: u1.id, lat: d1.lat, lng: d1.lng, actor: "test", actorLabel: "Tester", at: new Date(Date.now() + 1800000) });
  console.log("UNDELIVERED no call", noCall.risk.score, noCall.risk.decision, noCall.statusAfter);
  if (noCall.risk.decision === "GREEN") throw new Error("Undelivered without call must not be GREEN");
  await sendDoorstepPing(db, { shipmentId: u1.id, actor: "test", historical: true, at: new Date(Date.now() + 2400000) });
  const ok = await submitAttempt(db, { claimType: "UNDELIVERED", undeliveredReason: "Customer not available", actorLabel: "Tester", photoData: "x", shipmentId: u1.id, lat: d1.lat, lng: d1.lng, actor: "test", at: new Date(Date.now() + 2700000) });
  console.log("UNDELIVERED genuine", ok.risk.score, ok.risk.decision, ok.statusAfter);
  if (ok.risk.decision !== "GREEN" || ok.statusAfter !== "UNDELIVERED") throw new Error("Genuine undelivered should be GREEN");
  const [c2] = await db.select().from(schema.customers).where(eq(schema.customers.id, u2.customerId));
  const d2 = offsetM(c2.lat, c2.lng, 20);
  const p2 = await sendDoorstepPing(db, { shipmentId: u2.id, actor: "test", historical: true, at: new Date(Date.now() + 3000000) });
  await recordDoorstepReply(db, p2.id, "test:customer");
  const ans = await submitAttempt(db, { claimType: "UNDELIVERED", undeliveredReason: "Customer not available", shipmentId: u2.id, lat: d2.lat, lng: d2.lng, actor: "test", actorLabel: "Tester", at: new Date(Date.now() + 3300000) });
  console.log("UNDELIVERED customer replied", ans.risk.score, ans.risk.decision);
  const u3 = open[open.length - 3];
  const [c3] = await db.select().from(schema.customers).where(eq(schema.customers.id, u3.customerId));
  const d3 = offsetM(c3.lat, c3.lng, 15);
  await sendDoorstepPing(db, { shipmentId: u3.id, actor: "test", historical: true, at: new Date(Date.now() + 3400000) });
  const nf = await submitAttempt(db, { claimType: "UNDELIVERED", undeliveredReason: "Address not found", photoData: "x", shipmentId: u3.id, lat: d3.lat, lng: d3.lng, actor: "test", actorLabel: "Tester", at: new Date(Date.now() + 3600000) });
  console.log("UNDELIVERED address not found at the door", nf.risk.score, nf.risk.decision);
  if (nf.risk.decision === "GREEN") throw new Error("Address not found at the address must not be GREEN");
  // Either-or geofence: 100 m from the address, or 100 m from the customer wherever they are.
  const expect = (name: string, ok: boolean, info: unknown) => { console.log(ok ? "ok  " : "FAIL", name, info); if (!ok) throw new Error(name); };
  const geoOf = (r: { risk: { checks: { key: string; status: string; detail: string }[] } }) => r.risk.checks.find((c) => c.key === "geofence")!;
  const t0 = Date.now() + 4 * 3600000, when = (min: number) => new Date(t0 + min * 60000);
  const pick = async (n: number) => { const s = open[open.length - n]; const [c] = await db.select().from(schema.customers).where(eq(schema.customers.id, s.customerId)); return { s, c }; };
  const share = async (shipmentId: string, p: { lat: number; lng: number }, o: { source?: "device" | "whatsapp" | "simulated"; accuracyM?: number; at?: Date } = {}) => {
    await saveLocation(db, { shipmentId, ...p, accuracyM: o.accuracyM ?? 12, source: o.source ?? "device", actor: "customer:share" });
    await db.update(schema.customerLocations).set({ sharedAt: o.at ?? when(0) }).where(eq(schema.customerLocations.shipmentId, shipmentId));
  };
  const gps = (p: { lat: number; lng: number }, at: Date) => ({ lat: p.lat, lng: p.lng, locationSource: "device" as const, accuracyM: 10, fixAt: at.getTime() - 5000 });
  const base = { actor: "test", actorLabel: "Tester", photoData: "x", signatureData: "data:image/png;base64,x" };

  const A = await pick(4), away = offsetM(A.c.lat, A.c.lng, 6000), withThem = offsetM(away.lat, away.lng, 30);
  expect("99 m from the address is in range", geoOf(await submitAttempt(db, { ...base, shipmentId: A.s.id, ...gps(offsetM(A.c.lat, A.c.lng, 99), when(-60)), at: when(-60) })).status === "pass", "");
  expect("120 m from the address alone is not", geoOf(await submitAttempt(db, { ...base, shipmentId: A.s.id, ...gps(offsetM(A.c.lat, A.c.lng, 120), when(-50)), at: when(-50) })).status === "warn", "");
  const no = await issueOtp(db, { shipmentId: A.s.id, ...gps(withThem, when(1)), actor: "test", at: when(1) }).then(() => null, (e: Error) => e.message);
  expect("6 km away with nothing shared: OTP refused", !!no, no);
  await share(A.s.id, away);
  const met = await issueOtp(db, { shipmentId: A.s.id, ...gps(withThem, when(2)), actor: "test", at: when(2) });
  expect("30 m from the customer, 6 km from home: OTP sent", met.matchedBy === "customer", met.distanceM);
  const del = await submitAttempt(db, { ...base, shipmentId: A.s.id, ...gps(withThem, when(3)), otp: met.otp, at: when(3) });
  expect("delivered with the customer is in range and never RED", del.matchedBy === "customer" && geoOf(del).status === "pass" && del.risk.decision !== "RED", `${del.risk.decision} ${del.risk.score}: ${geoOf(del).detail}`);

  const B = await pick(5), bAway = offsetM(B.c.lat, B.c.lng, 6000);
  const otpAt = async (min: number) => issueOtp(db, { shipmentId: B.s.id, ...gps(offsetM(bAway.lat, bAway.lng, 30), when(min)), actor: "test", at: when(min) }).then(() => "sent", () => "refused");
  await share(B.s.id, bAway, { at: when(-16) }); expect("a location older than 15 min does not count", (await otpAt(0)) === "refused", "");
  await share(B.s.id, bAway, { accuracyM: 400 }); expect("a ±400 m location does not count", (await otpAt(1)) === "refused", "");
  await share(B.s.id, bAway, { source: "simulated" }); expect("a simulated customer never clears a real GPS fix", (await otpAt(1)) === "refused", "");
  await share(B.s.id, offsetM(bAway.lat, bAway.lng, 400)); expect("400 m from the customer is out of range", (await otpAt(1)) === "refused", "");
  await share(B.s.id, bAway);
  await sendDoorstepPing(db, { shipmentId: B.s.id, actor: "test", historical: true, at: when(1) });
  const absent = await submitAttempt(db, { ...base, claimType: "UNDELIVERED", undeliveredReason: "Customer not available", shipmentId: B.s.id, ...gps(offsetM(bAway.lat, bAway.lng, 30), when(4)), at: when(4) });
  expect("'not available' beside a customer who shared is not GREEN", absent.risk.decision !== "GREEN", `${absent.risk.decision} ${absent.risk.score}`);
  const C = await pick(6), home = offsetM(C.c.lat, C.c.lng, 10);
  const g = await issueOtp(db, { shipmentId: C.s.id, ...gps(home, when(5)), actor: "test", at: when(5) });
  await share(C.s.id, offsetM(C.c.lat, C.c.lng, 3000), { at: when(5) });
  const at = await submitAttempt(db, { ...base, shipmentId: C.s.id, ...gps(home, when(6)), otp: g.otp, at: when(6) });
  expect("at the address still passes when the customer is elsewhere", at.matchedBy === "address" && geoOf(at).status === "pass", geoOf(at).detail);
  const [left] = await db.select().from(schema.customerLocations).where(eq(schema.customerLocations.shipmentId, C.s.id));
  expect("the live position is deleted once the delivery is final", at.statusAfter === "OUT_FOR_DELIVERY" ? left.lat !== null : left.lat === null, at.statusAfter);

  const heard = ([["assistant", "DoorProof here:", true], ["assistant", "What would you like to know?", true], ["user", "दिल्ली में", false], ["user", "दिल्ली में कितने riders", true], ["user", "हैं", false], ["assistant", "Delhi में", true], ["user", "हैं?", true], ["assistant", "3", true], ["assistant", "riders हैं", true], ["assistant", ".", true]] as const)
    .reduce<Turn[]>((t, [role, text, final]) => addFragment(t, role, text, final), []).map(turnText);
  expect("voice fragments become one line per turn", JSON.stringify(heard) === JSON.stringify(["DoorProof here: What would you like to know?", "दिल्ली में कितने riders हैं?", "Delhi में 3 riders हैं."]), heard);

  const rows = await db.select().from(schema.auditEvents);
  console.log("chain", verifyChain(rows).valid, rows.length);
  await db.execute(sql.raw(`update audit_events set payload = jsonb_set(payload, '{riskScore}', '5') where seq = 3`));
  const v2 = verifyChain(await db.select().from(schema.auditEvents));
  console.log("after tamper", v2.valid, v2.firstBrokenSeq);
}
main().catch((e) => { console.error(e); process.exit(1); });
