export type Decision = "GREEN" | "AMBER" | "RED";
export type CheckStatus = "pass" | "warn" | "fail";
export interface Check { key: string; label: string; status: CheckStatus; points: number; detail: string }
export interface RiskInput {
  distanceM: number;
  otpProvided: boolean;
  otpValid: boolean;
  photoProvided: boolean;
  submittedHour: number; // 0-23 local hour
  secondsSinceRiderLastSubmission: number | null;
  riderRecentRedCount: number;
  customerDisputes: number;
  priorAttemptsOnShipment: number;
}
export interface RiskResult { score: number; decision: Decision; checks: Check[]; reasons: string[]; nextAction: string }

/**
 * Deterministic, explainable rule-based risk model. Every point added is traceable
 * to a named check. This is not a trained ML model.
 */
export function assessRisk(i: RiskInput): RiskResult {
  const checks: Check[] = [];

  // 1. Geofence (simulated or device location vs destination)
  if (i.distanceM <= 150) checks.push({ key: "geofence", label: "Location within delivery geofence", status: "pass", points: 0, detail: `${i.distanceM} m from destination (limit 150 m)` });
  else if (i.distanceM <= 500) checks.push({ key: "geofence", label: "Location within delivery geofence", status: "warn", points: 20, detail: `${i.distanceM} m from destination, outside 150 m geofence` });
  else if (i.distanceM <= 1000) checks.push({ key: "geofence", label: "Location within delivery geofence", status: "fail", points: 35, detail: `${i.distanceM} m from destination` });
  else checks.push({ key: "geofence", label: "Location within delivery geofence", status: "fail", points: 55, detail: `${(i.distanceM / 1000).toFixed(2)} km from destination: rider was not at the door` });

  // 2. Customer OTP
  if (i.otpProvided && i.otpValid) checks.push({ key: "otp", label: "Customer OTP verified", status: "pass", points: 0, detail: "OTP matched the code issued to the customer" });
  else if (i.otpProvided) checks.push({ key: "otp", label: "Customer OTP verified", status: "fail", points: 40, detail: "OTP entered does not match the issued code" });
  else checks.push({ key: "otp", label: "Customer OTP verified", status: "fail", points: 25, detail: "No OTP submitted: no proof the customer was present" });

  // 3. Photo evidence
  checks.push(i.photoProvided
    ? { key: "photo", label: "Delivery photograph captured", status: "pass", points: 0, detail: "Photo evidence attached and fingerprinted (SHA-256)" }
    : { key: "photo", label: "Delivery photograph captured", status: "warn", points: 15, detail: "No photo evidence attached" });

  // 4. Behavioural signals
  const odd = i.submittedHour >= 22 || i.submittedHour < 6;
  checks.push(odd
    ? { key: "timing", label: "Delivery time plausible", status: "warn", points: 10, detail: `Submitted at ${String(i.submittedHour).padStart(2, "0")}:00, outside normal delivery window` }
    : { key: "timing", label: "Delivery time plausible", status: "pass", points: 0, detail: "Within normal delivery window (06:00 to 22:00)" });

  const burst = i.secondsSinceRiderLastSubmission !== null && i.secondsSinceRiderLastSubmission < 120;
  checks.push(burst
    ? { key: "velocity", label: "Submission velocity normal", status: "fail", points: 10, detail: `Rider submitted another status ${i.secondsSinceRiderLastSubmission}s earlier: bulk-marking pattern` }
    : { key: "velocity", label: "Submission velocity normal", status: "pass", points: 0, detail: "No rapid back-to-back status submissions" });

  checks.push(i.riderRecentRedCount >= 2
    ? { key: "rider_history", label: "Rider history clean", status: "warn", points: 10, detail: `${i.riderRecentRedCount} RED attempts by this rider in history` }
    : { key: "rider_history", label: "Rider history clean", status: "pass", points: 0, detail: `${i.riderRecentRedCount} prior RED attempts` });

  checks.push(i.customerDisputes >= 2
    ? { key: "disputes", label: "Customer dispute history", status: "warn", points: 5, detail: `Customer has raised ${i.customerDisputes} past "not received" disputes` }
    : { key: "disputes", label: "Customer dispute history", status: "pass", points: 0, detail: `${i.customerDisputes} past disputes` });

  checks.push(i.priorAttemptsOnShipment >= 2
    ? { key: "repeat", label: "Repeated attempts", status: "warn", points: 5, detail: `${i.priorAttemptsOnShipment} earlier attempts on this shipment` }
    : { key: "repeat", label: "Repeated attempts", status: "pass", points: 0, detail: `${i.priorAttemptsOnShipment} earlier attempts` });

  const score = Math.max(0, Math.min(100, checks.reduce((s, c) => s + c.points, 0)));

  let decision: Decision = score >= 60 ? "RED" : score >= 30 ? "AMBER" : "GREEN";
  // Hard rules: being >1 km away or a wrong OTP can never be auto-verified.
  if (i.distanceM > 1000) decision = "RED";
  if (decision === "GREEN" && !(i.otpProvided && i.otpValid)) decision = "AMBER";

  const reasons = checks.filter((c) => c.points > 0).map((c) => `${c.label}: ${c.detail} (+${c.points})`);
  if (reasons.length === 0) reasons.push("All verification checks passed");

  const nextAction =
    decision === "GREEN" ? "Status update accepted. Shipment marked DELIVERED in the official tracking system."
    : decision === "AMBER" ? "Status held. WhatsApp confirmation sent to customer; shipment updates only after the customer confirms."
    : "Status blocked. Official shipment status left unchanged and the attempt sent to the Fraud Investigation Centre.";

  return { score, decision, checks, reasons, nextAction };
}
