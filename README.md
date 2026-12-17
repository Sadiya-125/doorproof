# DoorProof for Blue Dart

> Every delivery status gets checked at the door, before it's saved.

Blue Dart takes about 40,000 complaint calls a month, and roughly half of them start with a wrong "Delivered" or "Undelivered" status. DoorProof sits between the rider's tap and the tracking system. Each status is scored by an explainable risk engine and gets one of three decisions:

| Decision | Meaning | What happens to the tracking status |
| --- | --- | --- |
| GREEN | Verified at the door | Saved as claimed (`DELIVERED` or `UNDELIVERED`), no extra step for anyone |
| AMBER | Uncertain | Held; the customer is asked YES or NO on WhatsApp |
| RED | Suspicious | Held; an exception opens for a supervisor |

## Meet the customer, not just the address

The rider must be within **100 m of the delivery address, or within 100 m of the customer, wherever the customer is**. Either one is enough.

1. The rider taps **Ask for their location** (or asks the assistant to).
2. The customer gets a WhatsApp with a private link. They share their live position from the page, or send a location pin in the chat.
3. The Rider App shows both distances side by side, "At the address" or "With the customer". The OTP unlocks when one of them is in range.
4. Both distances, and which one counted, are stored with the attempt and in TrustTrace.

What keeps it honest: a shared position counts for 15 minutes and only if it is accurate to 100 m. A simulated customer position is labelled and never counts for a rider using real GPS. The link goes only to the customer's phone and is hidden in the staff log. "Customer not available" is refused as a reason when the customer had just shared where they were. The live position is deleted when the customer stops or the delivery is final; only the place where they were met is kept, as evidence.

## Who can do what

The first time someone signs in (for example with Google) they choose a role on three cards. Nobody is given one by default, and nothing opens until they choose.

| Role | Sees | Can do |
| --- | --- | --- |
| Rider | Rider App, their settings | Send OTPs and messages, submit statuses |
| Supervisor | Control Tower, Shipments, Exceptions, TrustTrace, Insights | Decide cases, record customer answers |
| Administrator | Everything | The above, approve and change roles, change data through the assistant, reset the dataset |

Rider and Supervisor start at once. Administrator is a request that an existing administrator approves under **Settings, Team and roles**. The accounts in `ADMIN_USER_IDS` skip the approval, so the first administrator can get in. Roles are stored in Clerk `publicMetadata`, which a browser cannot write; every page and API route checks them on the server, and each change is recorded in TrustTrace as `ROLE_ASSIGNED`. Any signed-in person can choose Supervisor, so restrict sign-ups in Clerk before real use.

## What is checked

Every status passes a zero-trust gateway on the server. Nothing from the rider's phone is taken on trust.

- **Rider identity**: the status must come from a signed-in account; the account and the assigned rider are written to the record.
- **Smart geofencing**: within 100 m of the delivery address or of the customer's shared location (see above), plus the GPS accuracy radius and the age of the fix (over 2 minutes old is rejected). Simulated positions are labelled and scored as such.
- **Geo-locked WhatsApp OTP**: the code is generated and sent only when the rider is in range of the address or the customer, is valid for 10 minutes, and is checked again against the rider's location when the status is submitted. A used code cannot be replayed.
- **Digital proof of delivery**: handover photo and customer signature, each fingerprinted with SHA-256, plus the OTP.
- **Intelligent Undelivered verification**: a valid reason code that fits the evidence (for example, "Address not found" while standing at the address is rejected; "Premises closed" needs a photo taken at the premises; "Customer refused" always goes to the customer to confirm), a doorstep photo and the doorstep WhatsApp.
- **Contact attempt**: before an Undelivered status, the rider app sends the customer a WhatsApp saying the delivery partner is at the door. No message, a message over 30 minutes earlier, a status less than a minute after it, or a customer reply (they were reachable) all count against the status.
- **Customer confirmation**: WhatsApp YES or NO, applied automatically through the Twilio webhook.
- **Behaviour flags**: off-hours statuses, bulk-marking bursts, rider history, customer complaint history, repeat attempts.

The scoring is a transparent weighted rule model (`src/lib/risk.ts`). It is not a trained ML model.

## Screens

- **Control Tower** (`/`): Complaint Shield (wrong statuses stopped, share verified with zero extra steps, and a network projection of complaint calls avoided under a catch-rate assumption you set), KPIs, network map, decision charts, latest held statuses.
- **Shipments** (`/shipments`, `/shipments/[id]`): tracking status next to DoorProof's verification, evidence, map and radar, doorstep contact, timeline, messages.
- **Rider App** (`/rider`): distance to the address and to the customer, map, the rider's device GPS ("Use my GPS", with accuracy and fix time) or a labelled simulated doorstep position, Delivered or Undelivered, a geo-locked OTP on WhatsApp, handover photo and customer signature, the doorstep WhatsApp, and the live verdict with the four gateway pillars.
- **Exceptions** (`/investigations`): held statuses for a supervisor and checks awaiting a customer reply, in one place. Refreshes itself so WhatsApp replies appear live.
- **TrustTrace** (`/trusttrace`): SHA-256 hash-chained ledger of every status, call, reply and decision, with an integrity check.
- **Insights** (`/insights`): rider risk factors (including Undelivered without a call) and rider-customer pairs worth a look.
- **Assistant** (the "Ask DoorProof" button on every page): chat and voice over the same tools. See below.
- **Customer check** (`/confirm/<signed token>`): the page a customer opens from the WhatsApp question to answer by voice or with one tap.
- **Share location** (`/share/<signed token>`): the page a customer opens to be met where they are. The link lasts 2 hours.
- **Welcome** (`/welcome`): the role cards shown after the first sign-in.
- **Settings** (`/settings`): your role; for administrators also the team, integration status and dataset reset.

## Assistant: chat, Neon MCP and voice

One set of tools (`src/lib/assistant/tools.ts`) serves both chat and voice, with the same roles and rules.

| Who | What they use it for |
| --- | --- |
| Supervisor | "What needs my attention?", a spoken or written case brief, approve, reject or reverify a case, record a customer's answer |
| Administrator | The above, plus any question in SQL, schema and database diagnostics, and data changes through Neon MCP |
| Rider | Open deliveries, what proof a status needs, sending the doorstep WhatsApp, asking a customer for their location, hands-free |
| Customer | Answers an AMBER check by voice in English, Hindi or Hinglish. A "no" opens a case, exactly like a WhatsApp NO |

**Languages.** Voice listens and replies in English, Hindi and Hinglish, following whatever the speaker last used. Vapi bills calls by the minute after its starter credit, whichever of these languages is spoken.

**How it stays trustworthy.** An assistant that could edit a status would defeat the product, so the limits are in Postgres and on the server, not in the prompt:

- SQL runs through Neon's hosted MCP server as one of two restricted roles (`scripts/assistant-roles.ts`). `assistant_reader` is read-only and cannot read OTPs, raw photos, signatures, account emails or customers' live locations. `assistant_writer` can change riders, customers and shipment details, and create its own tables or views. It has no permission to change a shipment's status, verification results, evidence, cases, messages or the ledger.
- Every change shows the exact action (and SQL) with Confirm and Cancel. Chat confirmations are signed by the server, so an edited or forged one is refused. Voice can only prepare a change; the signed-in user confirms it on screen.
- Only administrators can change the database.
- It answers only about DoorProof. Unrelated questions (general knowledge, coding, recipes, news) are declined in one sentence. This rule is in the prompt, unlike the limits above.
- Each database change is written to TrustTrace as `ASSISTANT_DB_CHANGE` with its SQL and the person who confirmed it.
- Vapi calls our tool webhook with a short-lived signed token that fixes the user and role for that call. Customer links are signed, last 48 hours, and can do one thing: answer that check. The staff message log hides them.

**Setup**

1. Chat: set `GEMINI_API_KEY` (Google AI Studio). `ASSISTANT_MODEL` is optional and defaults to `gemini-3.8-flash`. When that model is overloaded, out of quota or slow to start, the assistant switches to `gemini-3.5-flash-lite` by itself.
2. Neon MCP: create a project-scoped API key, set `NEON_API_KEY` and `NEON_PROJECT_ID`, then run `DATABASE_URL=<owner url> npm run db:assistant-roles` once. `NEON_BRANCH_ID` optionally points the assistant at another branch; it must match the branch in `DATABASE_URL`.
3. Voice: replace the `your-vapi-public-key` placeholder in `NEXT_PUBLIC_VAPI_WEB_TOKEN` with your Vapi public key, then rebuild or redeploy, because it is read at build time. Until then voice shows as not connected. The private key is not needed. The Vapi account needs credit. Vapi calls back to the site, so voice works on a public URL and not on localhost.
4. Both: set `ASSISTANT_SECRET` to a random value, for example from `openssl rand -hex 32`.

## Running locally

```bash
npm install
cp .env.example .env.local   # fill in what you have
npm run dev
```

With no env vars, the app boots an embedded in-memory Postgres (PGlite), creates the schema and seeds the reference dataset (3 hubs, 10 riders, 30 customers, 50 shipments). Accounts are never seeded: the `users` table holds the people who sign in with Clerk, and every ledger entry names them. Seeded records use stable IDs, so links to them work on every server instance. Records you create are only durable with Neon.

`npm run smoke` runs a headless test of every Delivered and Undelivered path, the either-or location rule, and ledger tamper detection.

## Integrations

**Neon.** Set `DATABASE_URL`. The schema is applied and seeded on first request. The seed is versioned (`SEED_VERSION` in `src/lib/db/index.ts`, stored in `app_meta`): bumping it wipes every table and reseeds on the next request, including records created in the app.

**Clerk.** Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`. All routes then require sign-in and a role. Put your own Clerk user ID in `ADMIN_USER_IDS` so you can choose Administrator; you can also set `publicMetadata.role` in the Clerk dashboard.

**Twilio WhatsApp.** Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_NUMBER` (the sandbox number is `+14155238886`). In the Twilio console, set the sandbox's "When a message comes in" URL to `https://<your-domain>/api/twilio/whatsapp` (POST). Requests are checked against `X-Twilio-Signature`. Because the customers are synthetic, set `TWILIO_TEST_RECIPIENT` to your own WhatsApp number after joining the sandbox: outgoing questions go there, and your YES or NO answers the latest pending check. A location pin sent from it answers the latest location request. The sandbox only delivers to numbers that joined it, and free-form messages only within 24 hours of your last message to it.


**Maps.** `NEXT_PUBLIC_MAPTILER_KEY` (MapLibre with MapTiler streets and satellite tiles) and `NEXT_PUBLIC_LOCATIONIQ_API_KEY` (address search and the "near" address under the rider pin). These are browser keys; restrict them to your domain in each dashboard. Without a MapTiler key the map falls back to OpenStreetMap tiles.

## Theme

Blue Dart blue `#065DAC` and green `#33A44C` (from public logo colour references: logotyp.us and whatthelogo.com). They are set once in `src/app/globals.css`; amber and red appear only as risk colours.

## Honesty notes

- The assistant is Google Gemini (chat) and a Vapi-hosted OpenAI model (voice). Neither scores deliveries: GREEN, AMBER and RED still come only from the rule engine. Conversations, including the records they quote, are sent to those providers.
- Seeded people, phones and addresses are synthetic. Seeded rider locations and the simulated rider and customer positions are labelled simulated; "Use my GPS" records the device location and is labelled Device GPS. Seeded proofs are stored as SHA-256 fingerprints only.
- With `TWILIO_TEST_RECIPIENT` set, every WhatsApp message for a seeded customer (OTP, confirmation question, notices) goes to that number, and replies from it answer the latest pending check.
- Without Clerk keys there is no sign-in; the role switcher is not authentication.
- The embedded database is per server instance and resets on cold start; use Neon for real persistence.
- The Complaint Shield projection multiplies the problem statement's figures by an assumed catch rate. It is not a measured result.

## License

Copyright © 2026 Sadiya Maheen Siddiqui. All rights reserved.

The code is public so it can be viewed and judged. It is not open source: copying, reusing or presenting it as your own needs written permission. See [LICENSE](LICENSE).
