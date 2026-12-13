# DoorProof

> Every delivery status gets checked at the door, before it's saved.

DoorProof is a verification layer that sits between a rider's "Delivered" tap and the official shipment tracking system. Each claim is scored by an explainable risk engine and gets one of three decisions:

| Decision | Meaning | What happens to the official status |
| --- | --- | --- |
| GREEN | Verified at the door (geofence, OTP, photo) | Updated to `DELIVERED` |
| AMBER | Uncertain | Unchanged; customer asked to confirm on WhatsApp |
| RED | Suspicious | Unchanged; case opened in the Fraud Investigation Centre |

## Modules

- **Operations Control Tower** (`/`): KPIs, risk distribution, 7-day activity, rider performance, fraud alerts, searchable shipments. All figures come from the database.
- **Shipments** (`/shipments`, `/shipments/[id]`): official status vs DoorProof verification overlay, evidence, timeline, comms.
- **Rider Simulator** (`/rider`): pick a shipment, simulate location (labelled simulated), OTP, photo; GREEN/AMBER/RED presets; live verdict with score, checks, reasons, next action and the TrustTrace hash.
- **Verification Centre** (`/verification`): every decision; AMBER claims awaiting customer WhatsApp confirmation.
- **Fraud Investigation Centre** (`/investigations`): queue, evidence viewer, history, approve / reject / request reverification. Every action updates the DB and appends a ledger event.
- **TrustTrace** (`/trusttrace`): SHA-256 hash-chained evidence ledger with a server-side integrity check and an admin-only tamper demonstration.
- **Predictive Delivery Intelligence** (`/predictive`): deterministic weighted model (failed attempts, route deviation, timing, submission bursts, dispute exposure) plus rider/customer relationship analysis. Not a trained ML model.
- **Settings** (`/settings`): integration status, access role (when Clerk is not configured), dataset reset.

## Risk model (`src/lib/risk.ts`)

Points: geofence (0 / 20 / 35 / 55 by distance), OTP (0 verified, 25 missing, 40 mismatch), photo missing 15, off-hours 10, submission burst 10, rider RED history 10, customer disputes 5, repeated attempts 5. Score is clamped to 0..100. `>= 60` RED, `>= 30` AMBER, otherwise GREEN. Hard rules: more than 1 km away is always RED; GREEN requires a verified OTP.

## TrustTrace (`src/lib/chain.ts`, `src/lib/ledger.ts`)

Each event payload (shipment, rider, timestamp, location, distance, OTP result, photo SHA-256 reference, risk score, decision, explanation, status before/after) is canonicalised (sorted-key JSON) and hashed as `sha256(prev_hash | payload)`. Verification recomputes every hash and link from the genesis hash.

## Stack

Next.js 16 (App Router, Route Handlers, `proxy.ts`), React 19, TypeScript, Tailwind CSS v4, shadcn-style UI components (hand-written in `src/components/ui` because the shadcn registry was unreachable from the build environment), Drizzle ORM, Neon Postgres, Clerk, Recharts, Lucide, Zod. Twilio is called over its REST API with `fetch`.

## Running locally

```bash
npm install
cp .env.example .env.local   # optional: fill in what you have
npm run dev
```

With no env vars, the app boots an embedded in-memory Postgres (PGlite), creates the schema and seeds a synthetic reference dataset automatically. Seeded records use stable IDs (`inv_seed0001`, ...), so links to them work on every server instance; records you create are only durable with Neon.

### Neon

Set `DATABASE_URL`. On first request DoorProof applies the idempotent schema (`src/lib/db/ddl.ts`, generated from `drizzle/0000_init.sql`) and seeds if `shipments` is empty. You can also use `npx drizzle-kit migrate`.

### Clerk

Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`. All routes then require sign-in and the role switcher is disabled. Set `publicMetadata.role` on users to `admin`, `supervisor` or `rider` (default `admin`).

### Twilio

Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_NUMBER`. Otherwise messages are simulated and logged with mode `simulated`.

## Walkthrough (the RED workflow)

1. Overview, then pick a shipment and click **Simulate**.
2. Click **1.8 km, no OTP**, then **Submit "Delivered" status**.
3. Verdict: RED, score about 80 to 95, official status **unchanged** (`OUT_FOR_DELIVERY`).
4. **Open investigation**: review evidence, then **Request reverification** or **Approve / Reject**.
5. **TrustTrace**: verify integrity (intact). As admin, run the integrity test on a record, verify again (broken at that record), then restore.

## Honesty notes

- All data is synthetic. Rider locations are simulated, never real GPS.
- Without Clerk keys there is no sign-in; the role switcher is not authentication.
- The embedded database is per server instance and resets on cold start; use Neon for real persistence.

`npx tsx scripts/check-core.ts` runs a headless smoke test of the GREEN/AMBER/RED workflow and chain tamper detection.
