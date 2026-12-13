export type Decision = "GREEN" | "AMBER" | "RED";
export type ClaimType = "DELIVERED" | "UNDELIVERED";
export type CheckStatus = "pass" | "warn" | "fail";
export interface Check { key: string; label: string; status: CheckStatus; points: number; detail: string }
export interface CallEvidence { outcome: string; ringSeconds: number; talkSeconds: number; minutesBefore: number }
export interface RiskInput {
  claimType: ClaimType;
  distanceM: number;
  otpProvided: boolean;
  otpValid: boolean;
  proofType: "photo" | "signature" | null;
  call: CallEvidence | null;
  submittedHour: number;
  secondsSinceRiderLastSubmission: number | null;
  riderRecentRedCount: number;
  customerDisputes: number;
  priorAttemptsOnShipment: number;
}
export interface RiskResult { score: number; decision: Decision; checks: Check[]; reasons: string[]; nextAction: string }

export const UNDELIVERED_REASONS = ["Customer not available", "Address not found", "Customer refused", "Premises closed"] as const;

/**
 * Deterministic, explainable rule-based risk model. Every point traces to a named check.
 * Not a trained ML model.
 */
export function assessRisk(i: RiskInput): RiskResult {
  const checks: Check[] = [];
  const geo = "Rider at the consignee's address";
  if (i.distanceM <= 150) checks.push({ key: "geofence", label: geo, status: "pass", points: 0, detail: `${i.distanceM} m from the address (geofence 150 m)` });
  else if (i.distanceM <= 500) checks.push({ key: "geofence", label: geo, status: "warn", points: 20, detail: `${i.distanceM} m from the address, outside the 150 m geofence` });
  else if (i.distanceM <= 1000) checks.push({ key: "geofence", label: geo, status: "fail", points: 35, detail: `${i.distanceM} m from the address` });
  else checks.push({ key: "geofence", label: geo, status: "fail", points: 55, detail: `${(i.distanceM / 1000).toFixed(2)} km from the address: the status was not captured at the doorstep` });

  if (i.claimType === "DELIVERED") {
    const otp = "Customer OTP verified";
    if (i.otpProvided && i.otpValid) checks.push({ key: "otp", label: otp, status: "pass", points: 0, detail: "OTP matched the code sent to the customer" });
    else if (i.otpProvided) checks.push({ key: "otp", label: otp, status: "fail", points: 40, detail: "OTP entered does not match the code sent to the customer" });
    else checks.push({ key: "otp", label: otp, status: "fail", points: 25, detail: "No OTP: no proof the customer received the parcel" });
    checks.push(i.proofType
      ? { key: "pod", label: "Digital proof of delivery", status: "pass", points: 0, detail: `${i.proofType === "signature" ? "Signature" : "Photo"} captured and fingerprinted (SHA-256)` }
      : { key: "pod", label: "Digital proof of delivery", status: "warn", points: 15, detail: "No photo or signature captured" });
  } else {
    const label = "Genuine contact attempt (masked call)";
    if (!i.call) checks.push({ key: "call", label, status: "fail", points: 40, detail: "No masked call to the customer before marking Undelivered" });
    else if (i.call.minutesBefore > 30) checks.push({ key: "call", label, status: "warn", points: 20, detail: `Last call was ${i.call.minutesBefore} min before the status, not at the doorstep` });
    else if (i.call.outcome === "answered") checks.push({ key: "call", label, status: "warn", points: 20, detail: `Customer answered (${i.call.talkSeconds}s talk) yet the parcel was not delivered` });
    else if (i.call.ringSeconds < 20) checks.push({ key: "call", label, status: "warn", points: 20, detail: `Call rang only ${i.call.ringSeconds}s before being cut` });
    else checks.push({ key: "call", label, status: "pass", points: 0, detail: `Call rang ${i.call.ringSeconds}s with no answer, ${i.call.minutesBefore} min before the status` });
    checks.push(i.proofType
      ? { key: "pod", label: "Doorstep photo of the attempt", status: "pass", points: 0, detail: "Photo of the closed door or premises captured" }
      : { key: "pod", label: "Doorstep photo of the attempt", status: "warn", points: 10, detail: "No doorstep photo captured" });
  }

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
  let decision: Decision = score >= 60 ? "RED" : score >= 30 ? "AMBER" : "GREEN";
  if (i.distanceM > 1000) decision = "RED";
  if (decision === "GREEN" && i.claimType === "DELIVERED" && !(i.otpProvided && i.otpValid)) decision = "AMBER";
  if (decision === "GREEN" && i.claimType === "UNDELIVERED" && checks.find((c) => c.key === "call")?.status !== "pass") decision = "AMBER";

  const reasons = checks.filter((c) => c.points > 0).map((c) => `${c.label}: ${c.detail} (+${c.points})`);
  if (reasons.length === 0) reasons.push("All verification checks passed");

  const what = i.claimType === "DELIVERED" ? "DELIVERED" : "UNDELIVERED";
  const nextAction =
    decision === "GREEN" ? `Accepted. Shipment marked ${what} in the tracking system with no extra step for the rider or customer.`
    : decision === "AMBER" ? `Held. The customer is asked on WhatsApp to confirm; the status is saved only if they reply YES.`
    : `Blocked. The official status is unchanged and the ${what} claim is escalated to the exceptions queue.`;

  return { score, decision, checks, reasons, nextAction };
}
