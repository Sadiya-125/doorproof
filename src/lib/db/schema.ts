import { pgTable, text, integer, doublePrecision, timestamp, jsonb, boolean, index, uniqueIndex, serial } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  role: text("role").notNull(), // admin | supervisor | rider
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const riders = pgTable("riders", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  hub: text("hub").notNull(),
  vehicle: text("vehicle").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("riders_hub_idx").on(t.hub)]);

export const customers = pgTable("customers", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  address: text("address").notNull(),
  hub: text("hub").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  disputes: integer("disputes").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const shipments = pgTable("shipments", {
  id: text("id").primaryKey(),
  awb: text("awb").notNull(),
  customerId: text("customer_id").notNull().references(() => customers.id),
  riderId: text("rider_id").notNull().references(() => riders.id),
  hub: text("hub").notNull(),
  description: text("description").notNull(),
  valueInr: integer("value_inr").notNull(),
  // Official tracking status. Only verified evidence or a supervisor may change it.
  status: text("status").notNull().default("OUT_FOR_DELIVERY"), // OUT_FOR_DELIVERY | DELIVERED | RETURNED
  // DoorProof verification overlay. Never overwrites status on its own.
  verificationState: text("verification_state").notNull().default("NONE"), // NONE | VERIFIED | AWAITING_CONFIRMATION | HELD_FOR_INVESTIGATION | REVERIFY_REQUIRED | CLAIM_REJECTED
  // Empty until a code is issued at the doorstep; an empty code never verifies.
  otp: text("otp").notNull().default(""),
  // Geo-locked OTP: when and how far from the address the current code was issued (null until one is issued in the geofence).
  otpIssuedAt: timestamp("otp_issued_at", { withTimezone: true }),
  otpIssueDistanceM: integer("otp_issue_distance_m"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("shipments_awb_idx").on(t.awb),
  index("shipments_rider_idx").on(t.riderId),
  index("shipments_customer_idx").on(t.customerId),
  index("shipments_status_idx").on(t.status),
]);

export const deliveryAttempts = pgTable("delivery_attempts", {
  id: text("id").primaryKey(),
  shipmentId: text("shipment_id").notNull().references(() => shipments.id),
  riderId: text("rider_id").notNull().references(() => riders.id),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  locationSource: text("location_source").notNull(), // simulated | device
  gpsAccuracyM: integer("gps_accuracy_m"),
  gpsFixAt: timestamp("gps_fix_at", { withTimezone: true }),
  /** From the delivery address. */
  distanceM: integer("distance_m").notNull(),
  // Where the customer was, when they had shared a usable location. Null when the address was the only target.
  customerLat: doublePrecision("customer_lat"),
  customerLng: doublePrecision("customer_lng"),
  customerDistanceM: integer("customer_distance_m"),
  customerLocationSource: text("customer_location_source"), // device | whatsapp | simulated
  otpProvided: boolean("otp_provided").notNull(),
  otpValid: boolean("otp_valid").notNull(),
  photoRef: text("photo_ref"),
  photoData: text("photo_data"),
  signatureData: text("signature_data"),
  signatureRef: text("signature_ref"),
  submittedBy: text("submitted_by"),
  claimedStatus: text("claimed_status").notNull(), // DELIVERED | UNDELIVERED
  undeliveredReason: text("undelivered_reason"),
  proofType: text("proof_type"), // photo | signature | null
  callId: text("call_id"),
  eventHash: text("event_hash"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("attempts_shipment_idx").on(t.shipmentId), index("attempts_rider_idx").on(t.riderId), index("attempts_created_idx").on(t.createdAt)]);

export const verificationResults = pgTable("verification_results", {
  id: text("id").primaryKey(),
  attemptId: text("attempt_id").notNull().references(() => deliveryAttempts.id),
  shipmentId: text("shipment_id").notNull().references(() => shipments.id),
  riskScore: integer("risk_score").notNull(),
  decision: text("decision").notNull(), // GREEN | AMBER | RED
  checks: jsonb("checks").notNull(),
  reasons: jsonb("reasons").notNull(),
  nextAction: text("next_action").notNull(),
  customerConfirmation: text("customer_confirmation").notNull().default("NOT_REQUIRED"), // NOT_REQUIRED | PENDING | CONFIRMED | DENIED
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("vr_shipment_idx").on(t.shipmentId), index("vr_decision_idx").on(t.decision)]);

export const investigations = pgTable("investigations", {
  id: text("id").primaryKey(),
  shipmentId: text("shipment_id").notNull().references(() => shipments.id),
  attemptId: text("attempt_id").notNull().references(() => deliveryAttempts.id),
  verificationId: text("verification_id").notNull().references(() => verificationResults.id),
  status: text("status").notNull(), // OPEN | REVERIFY_REQUESTED | APPROVED | REJECTED
  riskScore: integer("risk_score").notNull(),
  resolution: text("resolution"),
  resolvedBy: text("resolved_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("inv_status_idx").on(t.status), index("inv_shipment_idx").on(t.shipmentId)]);

// The customer's current position for one shipment, so a rider can meet them away from home.
// One row per shipment: a new position replaces the last, and no trail is kept.
export const customerLocations = pgTable("customer_locations", {
  shipmentId: text("shipment_id").primaryKey().references(() => shipments.id),
  requestedAt: timestamp("requested_at", { withTimezone: true }),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  accuracyM: integer("accuracy_m"),
  source: text("source"), // device | whatsapp | simulated
  sharedAt: timestamp("shared_at", { withTimezone: true }),
});

// TrustTrace: append-only, SHA-256 hash-chained evidence ledger.
export const auditEvents = pgTable("audit_events", {
  id: serial("id").primaryKey(),
  seq: integer("seq").notNull(),
  eventType: text("event_type").notNull(),
  shipmentId: text("shipment_id").references(() => shipments.id),
  actor: text("actor").notNull(),
  payload: jsonb("payload").notNull(),
  prevHash: text("prev_hash").notNull(),
  hash: text("hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("audit_seq_idx").on(t.seq), index("audit_shipment_idx").on(t.shipmentId)]);

export const communicationLogs = pgTable("communication_logs", {
  id: text("id").primaryKey(),
  shipmentId: text("shipment_id").references(() => shipments.id),
  channel: text("channel").notNull(), // whatsapp | sms
  recipient: text("recipient").notNull(),
  body: text("body").notNull(),
  mode: text("mode").notNull(), // live | simulated
  status: text("status").notNull(),
  providerId: text("provider_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("comm_shipment_idx").on(t.shipmentId)]);

// Doorstep contact attempts (WhatsApp "at your door" messages; columns kept from the call-log design: masked_number holds the channel, talk_seconds the reply delay). Validates that a genuine contact attempt preceded an UNDELIVERED status.
export const callLogs = pgTable("call_logs", {
  id: text("id").primaryKey(),
  shipmentId: text("shipment_id").notNull().references(() => shipments.id),
  riderId: text("rider_id").notNull().references(() => riders.id),
  maskedNumber: text("masked_number").notNull(),
  outcome: text("outcome").notNull(), // sent | replied | failed
  ringSeconds: integer("ring_seconds").notNull().default(0),
  talkSeconds: integer("talk_seconds").notNull().default(0),
  mode: text("mode").notNull(), // live | simulated
  providerId: text("provider_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("calls_shipment_idx").on(t.shipmentId)]);
