// SYNTHETIC REFERENCE DATASET. All people, phones, addresses and shipments are fictional.
import type { DB } from "./index";
import { customers, riders, shipments, users } from "./schema";
import { offsetM } from "../geo";
import { submitAttempt, actOnInvestigation, recordCustomerResponse } from "../services";
import { placeMaskedCall } from "../calls";
import { eq } from "drizzle-orm";
import { withSeededIds } from "../ids";
import { verificationResults } from "./schema";

export const HUBS = [
  { name: "Mumbai Andheri Hub", lat: 19.1136, lng: 72.8697, city: "Andheri East, Mumbai" },
  { name: "Bengaluru Whitefield Hub", lat: 12.9698, lng: 77.75, city: "Whitefield, Bengaluru" },
  { name: "Delhi Okhla Hub", lat: 28.5355, lng: 77.27, city: "Okhla Phase II, New Delhi" },
];

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const RIDERS = ["Arjun Patil", "Vikram Rao", "Imran Shaikh", "Suresh Gowda", "Manoj Yadav", "Karthik Reddy", "Ravi Kumar", "Deepak Singh", "Anil Verma", "Farhan Qureshi"];
const FIRST = ["Priya", "Rahul", "Ananya", "Rohan", "Sneha", "Aditya", "Kavya", "Nikhil", "Meera", "Siddharth", "Aisha", "Varun", "Pooja", "Kunal", "Divya"];
const LAST = ["Sharma", "Iyer", "Menon", "Kulkarni", "Gupta", "Nair", "Desai", "Bose", "Khan", "Joshi"];
const STREETS = ["MG Road", "Link Road", "Station Road", "Park Street", "Lake View Lane", "Temple Road", "Sector 4 Main Road", "Ring Road"];
const ITEMS = ["Smartphone", "Laptop", "Documents (legal)", "Medicines", "Headphones", "Camera lens", "Gold-plated jewellery", "Tablet", "Smartwatch", "Books", "Apparel", "Passport courier"];

const SEED_PHOTO = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="#e2e8f0"/><text x="160" y="95" font-family="sans-serif" font-size="16" text-anchor="middle" fill="#475569">SAMPLE DELIVERY PHOTO</text><text x="160" y="120" font-family="sans-serif" font-size="12" text-anchor="middle" fill="#64748b">placeholder evidence</text></svg>');

export async function seed(db: DB) {
  await withSeededIds(() => seedData(db));
}

async function seedData(db: DB) {
  const r = rng(42);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];

  await db.insert(users).values([
    { id: "usr_admin", name: "Operations Administrator", email: "admin@doorproof.local", role: "admin" },
    { id: "usr_supervisor", name: "Hub Supervisor", email: "supervisor@doorproof.local", role: "supervisor" },
    { id: "usr_rider", name: "Field Rider", email: "rider@doorproof.local", role: "rider" },
  ]);

  const riderRows = RIDERS.map((name, i) => ({
    id: `RDR-${String(i + 1).padStart(2, "0")}`,
    name, phone: `+9190000${String(10000 + i).slice(-5)}`,
    hub: HUBS[i < 4 ? 0 : i < 7 ? 1 : 2].name,
    vehicle: i % 3 === 0 ? "EV scooter" : "Motorcycle",
  }));
  await db.insert(riders).values(riderRows);

  const custRows = Array.from({ length: 30 }, (_, i) => {
    const hub = HUBS[Math.floor(i / 10)];
    const p = offsetM(hub.lat, hub.lng, 400 + r() * 5000);
    const flip = r() > 0.5 ? 1 : -1;
    return {
      id: `CUS-${String(i + 1).padStart(3, "0")}`,
      name: `${FIRST[i % FIRST.length]} ${LAST[(i * 7) % LAST.length]}`,
      phone: `+9191111${String(20000 + i).slice(-5)}`,
      address: `${10 + Math.floor(r() * 290)}, ${pick(STREETS)}, ${hub.city}`,
      hub: hub.name,
      lat: +(hub.lat + (p.lat - hub.lat) * flip).toFixed(6),
      lng: p.lng,
      disputes: i === 4 || i === 17 ? 3 : i % 9 === 0 ? 1 : 0,
    };
  });
  await db.insert(customers).values(custRows);

  const ridersByHub = (hub: string) => riderRows.filter((x) => x.hub === hub);
  const shipRows = Array.from({ length: 50 }, (_, i) => {
    const c = custRows[(i * 7) % 30];
    const hubRiders = ridersByHub(c.hub);
    const rider = hubRiders[i % hubRiders.length];
    return {
      id: `SHP-${String(1001 + i)}`,
      awb: `BD${String(70412300 + i * 37)}IN`,
      customerId: c.id, riderId: rider.id, hub: c.hub,
      description: pick(ITEMS), valueInr: Math.round((500 + r() * 85000) / 10) * 10,
      status: "OUT_FOR_DELIVERY", verificationState: "NONE",
      otp: String(100000 + Math.floor(r() * 899999)),
    };
  });
  await db.insert(shipments).values(shipRows);

  // Historical attempts across the last 6 days, in chronological order.
  type Kind = "green" | "amber" | "red" | "red-burst" | "undel-ok" | "undel-fake";
  const plan: { idx: number; kind: Kind }[] = [];
  for (let i = 0; i < 30; i++) {
    const s = shipRows[i];
    const kind: Kind = s.riderId === "RDR-07" && i % 2 === 0 ? "red" : i % 11 === 3 ? "red-burst" : i % 6 === 1 ? "amber" : i % 7 === 5 ? "undel-ok" : i % 13 === 9 ? "undel-fake" : "green";
    plan.push({ idx: i, kind });
  }
  const start = Date.now() - 6 * 24 * 3600 * 1000;
  let t = start;
  const created: { kind: Kind; shipmentId: string; investigationId: string | null; verificationId: string }[] = [];
  for (const p of plan) {
    t += (3 + r() * 4) * 3600 * 1000;
    let at = new Date(Math.min(t, Date.now() - 3600 * 1000));
    const s = shipRows[p.idx];
    const c = custRows.find((x) => x.id === s.customerId)!;
    let loc = offsetM(c.lat, c.lng, 5 + r() * 60);
    let otp: string | null = s.otp;
    let photo: string | null = "seed-photo";
    if (p.kind === "amber") { loc = offsetM(c.lat, c.lng, 220 + r() * 200); otp = null; }
    if (p.kind === "red" || p.kind === "red-burst") {
      loc = offsetM(c.lat, c.lng, 1400 + r() * 2200); otp = null; photo = r() > 0.5 ? "seed-photo" : null;
      if (p.kind === "red") at = new Date(at.getTime() - (at.getTime() % 86400000) + 17.5 * 3600 * 1000 + r() * 3 * 3600 * 1000); // late-night IST
      if (at.getTime() > Date.now()) at = new Date(Date.now() - 2 * 3600 * 1000);
    }
    const undelivered = p.kind === "undel-ok" || p.kind === "undel-fake";
    if (p.kind === "undel-ok") {
      otp = null;
      await placeMaskedCall(db, { shipmentId: s.id, actor: `seed:${s.riderId}`, simulatedOutcome: "no_answer", at: new Date(at.getTime() - 4 * 60000) });
    }
    if (p.kind === "undel-fake") { otp = null; photo = null; loc = offsetM(c.lat, c.lng, 2600 + r() * 1500); }
    const res = await submitAttempt(db, {
      claimType: undelivered ? "UNDELIVERED" : "DELIVERED", undeliveredReason: undelivered ? "Customer not available" : null,
      proofType: photo ? "photo" : null,
      shipmentId: s.id, lat: loc.lat, lng: loc.lng, otp,
      photoData: photo ? SEED_PHOTO : null, photoHash: photo ? "synthetic-placeholder" : null, actor: `seed:${s.riderId}`, at, forceSimulatedComms: true,
    }).catch(() => null);
    if (res) created.push({ kind: p.kind, shipmentId: s.id, investigationId: res.investigationId, verificationId: res.verificationId });
  }

  // Resolve some history so the investigation centre shows a realistic mix.
  const reds = created.filter((c) => c.investigationId && c.kind !== "undel-fake");
  for (const [i, c] of reds.entries()) {
    if (i % 3 === 0) await actOnInvestigation(db, c.investigationId!, "reject", "Rider GPS trail inconsistent with address (synthetic case).", "seed:supervisor");
    else if (i % 3 === 1 && i < reds.length - 2) await actOnInvestigation(db, c.investigationId!, "reverify", "Asked rider to return with OTP (synthetic case).", "seed:supervisor");
  }
  const ambers = created.filter((c) => c.kind === "amber");
  for (const [i, a] of ambers.entries()) {
    const [v] = await db.select().from(verificationResults).where(eq(verificationResults.id, a.verificationId));
    if (v?.customerConfirmation === "PENDING" && i % 2 === 0) await recordCustomerResponse(db, a.verificationId, "CONFIRMED", "seed:customer");
  }
}
