/**
 * Creates the two Postgres roles the assistant uses through Neon MCP. Safe to re-run.
 * Run with the owner connection string:  DATABASE_URL=... npm run db:assistant-roles
 *
 * The limits live in Postgres, so they hold whatever the language model writes:
 *  - assistant_reader: SELECT only. No OTPs, no raw photos or signatures, no account emails, no customer live locations.
 *  - assistant_writer: the above, plus changes to master data and shipment assignment, and its own new tables or views.
 *    It cannot touch official status, verification results, evidence, cases, message logs or the TrustTrace ledger.
 */
import { neon } from "@neondatabase/serverless";
import { randomBytes } from "node:crypto";

const READ: Record<string, string> = {
  riders: "*", customers: "*", investigations: "*", verification_results: "*", audit_events: "*", communication_logs: "*", call_logs: "*",
  users: "id, name, role, created_at",
  shipments: "id, awb, customer_id, rider_id, hub, description, value_inr, status, verification_state, otp_issued_at, otp_issue_distance_m, created_at, updated_at",
  delivery_attempts: "id, shipment_id, rider_id, lat, lng, location_source, gps_accuracy_m, gps_fix_at, distance_m, customer_distance_m, customer_location_source, otp_provided, otp_valid, photo_ref, signature_ref, submitted_by, claimed_status, undelivered_reason, proof_type, call_id, event_hash, created_at",
};

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL to the owner connection string");
  const sql = neon(process.env.DATABASE_URL);
  const run = (q: string) => sql.query(q);

  // A new shipment starts out for delivery with no usable OTP, so the assistant never sets either column.
  await run(`ALTER TABLE shipments ALTER COLUMN status SET DEFAULT 'OUT_FOR_DELIVERY'`);
  await run(`ALTER TABLE shipments ALTER COLUMN otp SET DEFAULT ''`);

  for (const role of ["assistant_reader", "assistant_writer"]) {
    const found = await run(`SELECT 1 FROM pg_roles WHERE rolname = '${role}'`);
    if (!found.length) await run(`CREATE ROLE ${role} LOGIN PASSWORD '${randomBytes(24).toString("base64url")}aA1!'`);
    await run(`ALTER ROLE ${role} SET statement_timeout = '15s'`);
    await run(`GRANT USAGE ON SCHEMA public TO ${role}`);
    await run(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${role}`);
    for (const [table, cols] of Object.entries(READ)) await run(`GRANT SELECT ${cols === "*" ? "" : `(${cols})`} ON ${table} TO ${role}`);
  }
  await run(`ALTER ROLE assistant_reader SET default_transaction_read_only = on`);

  const w = "assistant_writer";
  await run(`GRANT INSERT, UPDATE, DELETE ON riders, customers TO ${w}`);
  await run(`GRANT INSERT (id, awb, customer_id, rider_id, hub, description, value_inr), UPDATE (customer_id, rider_id, hub, description, value_inr, updated_at), DELETE ON shipments TO ${w}`);
  await run(`GRANT CREATE ON SCHEMA public TO ${w}`);
  // Tables and views the assistant creates stay readable to its read-only role.
  await run(`GRANT ${w} TO CURRENT_USER`);
  await run(`ALTER DEFAULT PRIVILEGES FOR ROLE ${w} IN SCHEMA public GRANT SELECT ON TABLES TO assistant_reader`);
  console.log("assistant_reader and assistant_writer are ready");
}
main().catch((e) => { console.error(e); process.exit(1); });
