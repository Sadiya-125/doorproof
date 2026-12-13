# DoorProof for Blue Dart

> Every delivery status gets checked at the door, before it's saved.

Blue Dart takes about 40,000 complaint calls a month, and roughly half of them start with a wrong "Delivered" or "Undelivered" status. DoorProof sits between the rider's tap and the tracking system. Each status is scored by an explainable risk engine and gets one of three decisions:

| Decision | Meaning | What happens to the tracking status |
| --- | --- | --- |
| GREEN | Verified at the door | Saved as claimed (`DELIVERED` or `UNDELIVERED`), no extra step for anyone |
| AMBER | Uncertain | Held; the customer is asked YES or NO on WhatsApp |
| RED | Suspicious | Held; an exception opens for a supervisor |

## What is checked

Every status passes a zero-trust gateway on the server. Nothing from the rider's phone is taken on trust.

- **Rider identity**: the status must come from a signed-in account; the account and the assigned rider are written to the record.
- **Smart geofencing**: distance from the consignee's address against a 150 m geofence, plus the GPS accuracy radius and the age of the fix (over 2 minutes old is rejected). Simulated positions are labelled and scored as such.
- **Geo-locked WhatsApp OTP**: the code is generated and sent only when the rider's fix is inside the geofence, is valid for 10 minutes, and is checked again against the rider's location when the status is submitted. A used code cannot be replayed.
- **Digital proof of delivery**: handover photo and customer signature, each fingerprinted with SHA-256, plus the OTP.
- **Intelligent Undelivered verification**: a valid reason code that fits the evidence (for example, "Address not found" while standing at the address is rejected; "Premises closed" needs a photo; "Customer refused" always goes to the customer to confirm), a doorstep photo and the doorstep WhatsApp.
- **Contact attempt**: before an Undelivered status, the rider app sends the customer a WhatsApp saying the delivery partner is at the door. No message, a message over 30 minutes earlier, a status less than a minute after it, or a customer reply (they were reachable) all count against the status.
- **Customer confirmation**: WhatsApp YES or NO, applied automatically through the Twilio webhook.
- **Behaviour flags**: off-hours statuses, bulk-marking bursts, rider history, customer complaint history, repeat attempts.

The scoring is a transparent weighted rule model (`src/lib/risk.ts`). It is not a trained ML model.

## Screens

- **Control Tower** (`/`): Complaint Shield (wrong statuses stopped, share verified with zero extra steps, and a network projection of complaint calls avoided under a catch-rate assumption you set), KPIs, network map, decision charts, latest held statuses.
- **Shipments** (`/shipments`, `/shipments/[id]`): tracking status next to DoorProof's verification, evidence, map and radar, doorstep contact, timeline, messages.
- **Rider App** (`/rider`): map with geofence, the rider's device GPS ("Use my GPS", with accuracy and fix time) or a labelled simulated doorstep position, Delivered or Undelivered, a geo-locked OTP on WhatsApp, handover photo and customer signature, the doorstep WhatsApp, and the live verdict with the four gateway pillars.
- **Exceptions** (`/investigations`): held statuses for a supervisor and checks awaiting a customer reply, in one place. Refreshes itself so WhatsApp replies appear live.
- **TrustTrace** (`/trusttrace`): SHA-256 hash-chained ledger of every status, call, reply and decision, with an integrity check.
- **Insights** (`/insights`): rider risk factors (including Undelivered without a call) and rider-customer pairs worth a look.
- **Settings** (`/settings`): integration status, access role when Clerk is not configured, dataset reset.

## Running locally

```bash
npm install
cp .env.example .env.local   # fill in what you have
npm run dev
```

With no env vars, the app boots an embedded in-memory Postgres (PGlite), creates the schema and seeds the reference dataset (3 hubs, 10 riders, 30 customers, 50 shipments). Accounts are never seeded: the `users` table holds the people who sign in with Clerk, and every ledger entry names them. Seeded records use stable IDs, so links to them work on every server instance. Records you create are only durable with Neon.

`npm run smoke` runs a headless test of every Delivered and Undelivered path plus ledger tamper detection.

## Integrations

**Neon.** Set `DATABASE_URL`. The schema is applied and seeded on first request. The seed is versioned (`SEED_VERSION` in `src/lib/db/index.ts`, stored in `app_meta`): bumping it wipes every table and reseeds on the next request, including records created in the app.

**Clerk.** Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`. All routes then require sign-in; set `publicMetadata.role` to `admin`, `supervisor` or `rider`.

**Twilio WhatsApp.** Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_NUMBER` (the sandbox number is `+14155238886`). In the Twilio console, set the sandbox's "When a message comes in" URL to `https://<your-domain>/api/twilio/whatsapp` (POST). Requests are checked against `X-Twilio-Signature`. Because the customers are synthetic, set `TWILIO_TEST_RECIPIENT` to your own WhatsApp number after joining the sandbox: outgoing questions go there, and your YES or NO answers the latest pending check. The sandbox only delivers to numbers that joined it, and free-form messages only within 24 hours of your last message to it.


**Maps.** `NEXT_PUBLIC_MAPTILER_KEY` (MapLibre with MapTiler streets and satellite tiles) and `NEXT_PUBLIC_LOCATIONIQ_API_KEY` (address search and the "near" address under the rider pin). These are browser keys; restrict them to your domain in each dashboard. Without a MapTiler key the map falls back to OpenStreetMap tiles.

## Theme

Blue Dart blue `#065DAC` and green `#33A44C` (from public logo colour references: logotyp.us and whatthelogo.com). They are set once in `src/app/globals.css`; amber and red appear only as risk colours.

## Honesty notes

- Seeded people, phones and addresses are synthetic. Seeded rider locations and the "At the door (simulated)" position are labelled simulated; "Use my GPS" records the device location and is labelled Device GPS. Seeded proofs are stored as SHA-256 fingerprints only.
- With `TWILIO_TEST_RECIPIENT` set, every WhatsApp message for a seeded customer (OTP, confirmation question, notices) goes to that number, and replies from it answer the latest pending check.
- Without Clerk keys there is no sign-in; the role switcher is not authentication.
- The embedded database is per server instance and resets on cold start; use Neon for real persistence.
- The Complaint Shield projection multiplies the problem statement's figures by an assumed catch rate. It is not a measured result.
