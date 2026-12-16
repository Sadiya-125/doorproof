import type { Core } from "./data";
import { istHour } from "./ids";
import { matchGeofence } from "./risk";

export interface Factor { label: string; points: number; max: number; detail: string }
export interface RiderRisk { id: string; name: string; hub: string; score: number; band: "LOW" | "ELEVATED" | "HIGH"; factors: Factor[]; attempts: number }

/** Deterministic weighted scoring over persisted history. Not a trained ML model. */
export function riderRisk(d: Core): RiderRisk[] {
  const dec = new Map(d.verifications.map((v) => [v.attemptId, v.decision]));
  const ship = new Map(d.shipments.map((s) => [s.id, s]));
  const cust = new Map(d.customers.map((c) => [c.id, c]));
  return d.riders.map((r) => {
    const atts = d.attempts.filter((a) => a.riderId === r.id).sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
    const nonGreen = atts.filter((a) => dec.get(a.id) !== "GREEN").length;
    const deviated = atts.filter((a) => matchGeofence(a.distanceM, a.customerDistanceM).nearestM > 500).length;
    const late = atts.filter((a) => { const h = istHour(new Date(a.createdAt)); return h >= 22 || h < 6; }).length;
    let bursts = 0;
    for (let i = 1; i < atts.length; i++) if (+new Date(atts[i].createdAt) - +new Date(atts[i - 1].createdAt) < 120_000) bursts++;
    const custIds = new Set(atts.map((a) => ship.get(a.shipmentId)?.customerId));
    const disputes = [...custIds].reduce((s, id) => s + (cust.get(id ?? "")?.disputes ?? 0), 0);
    const undel = atts.filter((a) => a.claimedStatus === "UNDELIVERED");
    const undelNoCall = undel.filter((a) => !a.callId).length;
    const share = atts.length ? deviated / atts.length : 0;
    const factors: Factor[] = [
      { label: "Repeated failed or unverified attempts", points: Math.min(25, nonGreen * 5), max: 25, detail: `${nonGreen} of ${atts.length} attempts were not GREEN` },
      { label: "Route deviation at submission", points: Math.round(25 * share), max: 25, detail: `${deviated} submissions more than 500 m from the address and the customer (${Math.round(share * 100)}%)` },
      { label: "Undelivered without contact", points: Math.min(15, undelNoCall * 8), max: 15, detail: `${undelNoCall} of ${undel.length} Undelivered statuses had no doorstep WhatsApp` },
      { label: "Suspicious delivery timing", points: Math.min(15, late * 5), max: 15, detail: `${late} submissions between 22:00 and 06:00 IST` },
      { label: "Unusual submission bursts", points: Math.min(10, bursts * 5), max: 10, detail: `${bursts} statuses submitted under 2 minutes apart` },
      { label: "Customer dispute exposure", points: Math.min(10, disputes * 2), max: 10, detail: `${disputes} historical disputes across customers served` },
    ];
    const score = Math.min(100, factors.reduce((s, f) => s + f.points, 0));
    return { id: r.id, name: r.name, hub: r.hub, score, band: (score >= 50 ? "HIGH" : score >= 25 ? "ELEVATED" : "LOW") as RiderRisk["band"], factors, attempts: atts.length };
  }).sort((a, b) => b.score - a.score);
}

export function relationships(d: Core) {
  const dec = new Map(d.verifications.map((v) => [v.attemptId, v.decision]));
  const ship = new Map(d.shipments.map((s) => [s.id, s]));
  const cust = new Map(d.customers.map((c) => [c.id, c]));
  const rid = new Map(d.riders.map((r) => [r.id, r]));
  const pairs = new Map<string, { rider: string; customer: string; disputes: number; red: number; amber: number; shipments: Set<string> }>();
  for (const a of d.attempts) {
    const s = ship.get(a.shipmentId); if (!s) continue;
    const k = `${a.riderId}|${s.customerId}`;
    const p = pairs.get(k) ?? { rider: rid.get(a.riderId)?.name ?? a.riderId, customer: cust.get(s.customerId)?.name ?? s.customerId, disputes: cust.get(s.customerId)?.disputes ?? 0, red: 0, amber: 0, shipments: new Set<string>() };
    if (dec.get(a.id) === "RED") p.red++; if (dec.get(a.id) === "AMBER") p.amber++;
    p.shipments.add(a.shipmentId); pairs.set(k, p);
  }
  return [...pairs.values()].filter((p) => p.red > 0 || p.disputes >= 2).map((p) => ({ ...p, shipments: [...p.shipments], weight: p.red * 3 + p.amber + p.disputes })).sort((a, b) => b.weight - a.weight).slice(0, 10);
}
