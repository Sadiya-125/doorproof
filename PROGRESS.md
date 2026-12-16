# Development progress

## Done
- Schema (9 tables, FKs, indexes, timestamps), Drizzle migration, idempotent auto-bootstrap and synthetic seed (3 hubs, 10 riders, 30 customers, 50 shipments, mixed history).
- Explainable risk engine, GREEN/AMBER/RED state handling; RED never changes official status.
- TrustTrace hash chain, integrity verification, admin integrity test.
- All 8 navigation pages, role enforcement on every mutating route.
- Clerk (env-gated) with a local role switcher fallback; Twilio REST (env-gated) and simulation.
- `npm run build` passes; smoke test and HTTP tests of the RED workflow pass.

## v2: Blue Dart brief
- Undelivered statuses validated by a masked call (Twilio voice or simulated), with reason and doorstep photo.
- Signature as proof of delivery, alongside photo and OTP.
- Twilio WhatsApp inbound webhook with signature validation; YES/NO replies update the status live.
- MapLibre maps (MapTiler tiles), LocationIQ search and reverse geocoding, doorstep radar, network map.
- Complaint Shield impact panel on the Control Tower.
- Blue Dart colours; navigation cut to 7 items (Verification merged into Exceptions, Predictive renamed Insights, old URLs redirect).

## v3: assistant
- Chat (Gemini through the AI SDK) and voice (Vapi) on every page, sharing one role-aware tool registry.
- Neon MCP for queries, schema, diagnostics and confirmed data changes, limited by two Postgres roles.
- Signed confirmations for every change; database changes recorded in TrustTrace.
- Customer voice check linked from the AMBER WhatsApp message.

## v4: roles and meeting the customer
- Role cards after the first sign-in; no default role. Administrator needs approval, except accounts in `ADMIN_USER_IDS`. Team and roles screen in Settings.
- Every page guarded on the server by role; navigation and assistant tools follow the same table (`src/lib/roles.ts`).
- Location rule: within 100 m of the address or of the customer wherever they are, with a live-share link, WhatsApp pins and a labelled simulation.
- Assistant declines unrelated questions, and switches Gemini models when the main one is unavailable.

## v5: voice languages
- Voice replies in the language spoken: English, Hindi or Hinglish. Moved from the retired "Neha" voice to "Naina" (version 2).
- The voice transcript shows one complete message per turn instead of one bubble per speech fragment.

## Next
- Link each rider account to its rider record, so a rider sees only their own shipments.
- Restrict who may sign up in Clerk before real use.
- Connect Neon (`DATABASE_URL`) for durable multi-instance persistence.
- A native rider app with background location.
- Store photos and signatures in object storage instead of inline data URLs.
