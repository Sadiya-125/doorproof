export type Decision = "GREEN" | "AMBER" | "RED";
export type ClaimType = "DELIVERED" | "UNDELIVERED";
export type CheckStatus = "pass" | "warn" | "fail";
export interface Check { key: string; label: string; status: CheckStatus; points: number; detail: string }
/** Doorstep WhatsApp sent before an Undelivered status. outcome: sent | replied | failed. */
export interface CallEvidence { outcome: string; secondsBefore: number; replySeconds: number }
/** Where the customer was when they shared a usable location, measured against the rider's position. */
export interface CustomerSpot { distanceM: number; source: string; accuracyM: number | null; ageSec: number }
export interface RiskInput {
  claimType: ClaimType;
  /** Zero-trust identity: who is submitting, and for which assigned rider. */
  submittedBy: string | null;
  assignedRider: string;
  /** From the delivery address. */
  distanceM: number;
  /** Null when the customer has not shared a location, so only the address counts. */
  customer: CustomerSpot | null;
  locationSource: "device" | "simulated";
  gpsAccuracyM: number | null;
  gpsFixAgeSec: number | null;
  otpProvided: boolean;
  otpValid: boolean;
  /** Seconds since the current OTP was issued inside the geofence; null if it never was. */
  otpAgeSec: number | null;
  hasPhoto: boolean;
  hasSignature: boolean;
  undeliveredReason: string | null;
  call: CallEvidence | null;
  submittedHour: number;
  secondsSinceRiderLastSubmission: number | null;
  riderRecentRedCount: number;
  customerDisputes: number;
  priorAttemptsOnShipment: number;
}
export interface RiskResult { score: number; decision: Decision; checks: Check[]; reasons: string[]; nextAction: string }

/** The rider must be this close to the delivery address, or to the customer wherever they are. */
export const GEOFENCE_M = 100;
/** A shared customer location counts only while it is recent and precise enough to mean "within 100 m". */
export const CUSTOMER_LOCATION_MAX_AGE_SEC = 900;
export const CUSTOMER_LOCATION_MAX_ACCURACY_M = 100;
export const OTP_TTL_SEC = 600;
export const GPS_MAX_AGE_SEC = 120;
export const UNDELIVERED_REASONS = ["Customer not available", "Address not found", "Customer refused", "Premises closed"] as const;

/** The four questions the zero-trust gateway answers before any status is saved. */
export const PILLARS = [
  { key: "identity", label: "Rider identity", checks: ["identity"] },
  { key: "location", label: "Geolocation", checks: ["geofence", "gps_quality"] },
  { key: "customer", label: "Customer confirmation", checks: ["otp", "call"] },
  { key: "evidence", label: "Delivery evidence", checks: ["pod", "reason"] },
] as const;

/** The either-or rule in one place. by is what the rider is close enough to; nearest is what to measure from otherwise. */
export function matchGeofence(addressM: number, customerM: number | null): { by: "address" | "customer" | null; nearest: "address" | "customer"; nearestM: number } {
  const nearest = customerM !== null && customerM < addressM ? "customer" : "address";
  const by = addressM <= GEOFENCE_M ? "address" : customerM !== null && customerM <= GEOFENCE_M ? "customer" : null;
  return { by, nearest: by ?? nearest, nearestM: by === "address" ? addressM : Math.min(addressM, customerM ?? addressM) };
}
export const fmtMetres = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);

const ago = (sec: number) => (sec < 120 ? `${sec}s` : `${Math.round(sec / 60)} min`);

/**
 * Deterministic, explainable rule-based risk model. Every point traces to a named check.
 * Not a trained ML model.
 */
export function assessRisk(i: RiskInput): RiskResult {
  const checks: Check[] = [];

  // 1. Identity
  checks.push(i.submittedBy
    ? { key: "identity", label: "Rider identity", status: "pass", points: 0, detail: `Submitted by ${i.submittedBy} for the assigned rider ${i.assignedRider}` }
    : { key: "identity", label: "Rider identity", status: "fail", points: 60, detail: "No signed-in account behind this status" });

  // 2. Geolocation: distance, then the quality of the fix itself.
  const geo = `Rider within ${GEOFENCE_M} m of the address or the customer`;
  const fence = matchGeofence(i.distanceM, i.customer?.distanceM ?? null);
  const shared = i.customer ? `the location the customer shared${i.customer.source === "simulated" ? " (simulated)" : i.customer.source === "whatsapp" ? " on WhatsApp" : ""} ${ago(i.customer.ageSec)} earlier` : "";
  const both = i.customer ? `${fmtMetres(i.distanceM)} from the address and ${fmtMetres(i.customer.distanceM)} from ${shared}` : `${fmtMetres(i.distanceM)} from the address; the customer had not shared another location`;
  if (fence.by === "address") checks.push({ key: "geofence", label: geo, status: "pass", points: 0, detail: `At the address: ${i.distanceM} m away (limit ${GEOFENCE_M} m)` });
  else if (fence.by === "customer") checks.push({ key: "geofence", label: geo, status: "pass", points: 0, detail: `With the customer: ${i.customer!.distanceM} m from ${shared}, ${fmtMetres(i.distanceM)} from the address` });
  else if (fence.nearestM <= 500) checks.push({ key: "geofence", label: geo, status: "warn", points: 20, detail: both });
  else if (fence.nearestM <= 1000) checks.push({ key: "geofence", label: geo, status: "fail", points: 35, detail: both });
  else checks.push({ key: "geofence", label: geo, status: "fail", points: 55, detail: `${both}. The status was not captured at the doorstep or with the customer` });

  const fix = "Location fix fresh and precise";
  if (i.locationSource === "simulated") checks.push({ key: "gps_quality", label: fix, status: "warn", points: 5, detail: "Simulated position set for testing, not a device GPS fix" });
  else if (i.gpsFixAgeSec === null || i.gpsFixAgeSec > GPS_MAX_AGE_SEC) checks.push({ key: "gps_quality", label: fix, status: "fail", points: 25, detail: i.gpsFixAgeSec === null ? "No timestamp on the GPS fix" : `GPS fix was ${ago(i.gpsFixAgeSec)} old when the status was sent (limit ${GPS_MAX_AGE_SEC}s)` });
  else if (i.gpsAccuracyM === null || i.gpsAccuracyM > 500) checks.push({ key: "gps_quality", label: fix, status: "fail", points: 25, detail: i.gpsAccuracyM === null ? "GPS accuracy not reported" : `GPS accuracy ±${i.gpsAccuracyM} m is too coarse to place the rider` });
  else if (i.gpsAccuracyM > 100) checks.push({ key: "gps_quality", label: fix, status: "warn", points: 10, detail: `GPS accuracy ±${i.gpsAccuracyM} m, wider than the geofence allows for` });
  else checks.push({ key: "gps_quality", label: fix, status: "pass", points: 0, detail: `Device GPS ±${i.gpsAccuracyM} m, taken ${i.gpsFixAgeSec}s before the status` });

  // 3. Customer confirmation, and 4. evidence.
  if (i.claimType === "DELIVERED") {
    const otp = "Geo-locked OTP verified";
    if (i.otpProvided && i.otpValid && i.otpAgeSec !== null && i.otpAgeSec <= OTP_TTL_SEC) checks.push({ key: "otp", label: otp, status: "pass", points: 0, detail: `Matched the code sent ${ago(i.otpAgeSec)} earlier, sent while the rider was in range` });
    else if (i.otpProvided && i.otpValid && i.otpAgeSec !== null) checks.push({ key: "otp", label: otp, status: "fail", points: 30, detail: `Code expired: issued ${ago(i.otpAgeSec)} earlier (valid ${OTP_TTL_SEC / 60} min)` });
    else if (i.otpProvided && i.otpValid) checks.push({ key: "otp", label: otp, status: "fail", points: 30, detail: "Code was never issued with the rider in range" });
    else if (i.otpProvided) checks.push({ key: "otp", label: otp, status: "fail", points: 40, detail: "OTP entered does not match the code sent to the customer" });
    else checks.push({ key: "otp", label: otp, status: "fail", points: 25, detail: "No OTP: no proof the customer received the parcel" });
    const pod = "Digital proof of delivery";
    if (i.hasPhoto && i.hasSignature) checks.push({ key: "pod", label: pod, status: "pass", points: 0, detail: "Photo and customer signature captured, each fingerprinted (SHA-256)" });
    else if (i.hasPhoto || i.hasSignature) checks.push({ key: "pod", label: pod, status: "warn", points: 5, detail: `${i.hasPhoto ? "Photo" : "Signature"} captured, ${i.hasPhoto ? "no customer signature" : "no photo"}` });
    else checks.push({ key: "pod", label: pod, status: "warn", points: 15, detail: "No photo or signature captured" });
  } else {
    const label = "Customer contacted from the doorstep (WhatsApp)";
    if (!i.call) checks.push({ key: "call", label, status: "fail", points: 40, detail: "No doorstep WhatsApp to the customer before marking Undelivered" });
    else if (i.call.outcome === "failed") checks.push({ key: "call", label, status: "warn", points: 20, detail: "The doorstep WhatsApp could not be delivered, so the customer was never told" });
    else if (i.call.secondsBefore > 1800) checks.push({ key: "call", label, status: "warn", points: 20, detail: `Doorstep WhatsApp was sent ${ago(i.call.secondsBefore)} before the status, not at the door` });
    else if (i.call.outcome === "replied") checks.push({ key: "call", label, status: "warn", points: 20, detail: `Customer replied ${ago(i.call.replySeconds)} after the doorstep WhatsApp, so they were reachable` });
    else if (i.call.secondsBefore < 60) checks.push({ key: "call", label, status: "warn", points: 20, detail: `Marked Undelivered only ${i.call.secondsBefore}s after the doorstep WhatsApp; the customer had no time to respond` });
    else checks.push({ key: "call", label, status: "pass", points: 0, detail: `Doorstep WhatsApp sent ${ago(i.call.secondsBefore)} before the status, no reply` });

    checks.push(i.hasPhoto
      ? { key: "pod", label: "Doorstep photo of the attempt", status: "pass", points: 0, detail: "Photo of the door or premises captured and fingerprinted" }
      : { key: "pod", label: "Doorstep photo of the attempt", status: "warn", points: 10, detail: "No doorstep photo captured" });

    const rl = "Reason code consistent with evidence";
    const r = i.undeliveredReason;
    if (!r || !(UNDELIVERED_REASONS as readonly string[]).includes(r)) checks.push({ key: "reason", label: rl, status: "fail", points: 40, detail: `"${r ?? "none"}" is not a valid Undelivered reason code` });
    else if (r === "Address not found" && i.distanceM <= GEOFENCE_M) checks.push({ key: "reason", label: rl, status: "fail", points: 30, detail: `Address not found, yet the rider was ${i.distanceM} m from the geocoded address` });
    else if (r === "Premises closed" && i.distanceM > GEOFENCE_M) checks.push({ key: "reason", label: rl, status: "fail", points: 30, detail: `Premises closed, yet the rider was ${fmtMetres(i.distanceM)} from the premises` });
    else if (r === "Customer not available" && i.customer) checks.push({ key: "reason", label: rl, status: "fail", points: 30, detail: `Customer not available, yet they shared their location ${ago(i.customer.ageSec)} earlier and the rider was ${fmtMetres(i.customer.distanceM)} from it` });
    else if (r === "Premises closed" && !i.hasPhoto) checks.push({ key: "reason", label: rl, status: "fail", points: 20, detail: "Premises closed, with no photo of the closed premises" });
    else if (r === "Customer refused") checks.push({ key: "reason", label: rl, status: "warn", points: 0, detail: "A refusal is only accepted once the customer confirms it on WhatsApp" });
    else checks.push({ key: "reason", label: rl, status: "pass", points: 0, detail: `${r}: supported by the location and doorstep evidence` });
  }

  // 5. Behaviour patterns.
  const odd = i.submittedHour >= 22 || i.submittedHour < 6;
  checks.push(odd
    ? { key: "timing", label: "Status time plausible", status: "warn", points: 10, detail: `Submitted at ${String(i.submittedHour).padStart(2, "0")}:00 IST, outside the delivery window` }
    : { key: "timing", label: "Status time plausible", status: "pass", points: 0, detail: "Within the 06:00 to 22:00 IST delivery window" });
  const burst = i.secondsSinceRiderLastSubmission !== null && i.secondsSinceRiderLastSubmission < 120;
  checks.push(burst
    ? { key: "velocity", label: "Submission pattern normal", status: "fail", points: 10, detail: `Another status from this rider ${i.secondsSinceRiderLastSubmission}s earlier: bulk-marking pattern` }
    : { key: "velocity", label: "Submission pattern normal", status: "pass", points: 0, detail: "No rapid back-to-back status updates" });
  checks.push(i.riderRecentRedCount >= 2
    ? { key: "rider_history", label: "Rider history", status: "warn", points: 10, detail: `${i.riderRecentRedCount} earlier RED statuses by this rider` }
    : { key: "rider_history", label: "Rider history", status: "pass", points: 0, detail: `${i.riderRecentRedCount} earlier RED statuses` });
  checks.push(i.customerDisputes >= 2
    ? { key: "disputes", label: "Customer complaint history", status: "warn", points: 5, detail: `${i.customerDisputes} past wrong-status complaints` }
    : { key: "disputes", label: "Customer complaint history", status: "pass", points: 0, detail: `${i.customerDisputes} past complaints` });
  checks.push(i.priorAttemptsOnShipment >= 2
    ? { key: "repeat", label: "Repeat exceptions", status: "warn", points: 5, detail: `${i.priorAttemptsOnShipment} earlier attempts on this shipment` }
    : { key: "repeat", label: "Repeat exceptions", status: "pass", points: 0, detail: `${i.priorAttemptsOnShipment} earlier attempts` });

  const score = Math.max(0, Math.min(100, checks.reduce((s, c) => s + c.points, 0)));
  const st = (k: string) => checks.find((c) => c.key === k)?.status;
  let decision: Decision = score >= 60 ? "RED" : score >= 30 ? "AMBER" : "GREEN";
  // Hard gates: no status goes straight through unless every gateway pillar holds.
  if (fence.nearestM > 1000 || st("identity") === "fail") decision = "RED";
  if (decision === "GREEN" && (!fence.by || st("gps_quality") === "fail")) decision = "AMBER";
  if (decision === "GREEN" && i.claimType === "DELIVERED" && st("otp") !== "pass") decision = "AMBER";
  if (decision === "GREEN" && i.claimType === "UNDELIVERED" && (st("call") !== "pass" || st("reason") !== "pass")) decision = "AMBER";

  const reasons = checks.filter((c) => c.points > 0 || (c.status !== "pass" && c.key === "reason")).map((c) => `${c.label}: ${c.detail}${c.points ? ` (+${c.points})` : ""}`);
  if (reasons.length === 0) reasons.push("All verification checks passed");

  const what = i.claimType === "DELIVERED" ? "DELIVERED" : "UNDELIVERED";
  const nextAction =
    decision === "GREEN" ? `Accepted. Shipment marked ${what} in the tracking system with no extra step for the rider or customer.`
    : decision === "AMBER" ? `Held. The customer is asked on WhatsApp to confirm; the status is saved only if they reply YES.`
    : `Blocked. The official status is unchanged and the ${what} claim is escalated to the exceptions queue.`;

  return { score, decision, checks, reasons, nextAction };
}
