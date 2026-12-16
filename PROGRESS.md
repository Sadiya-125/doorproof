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

## Next
- Connect Neon (`DATABASE_URL`) for durable multi-instance persistence.
- Real device geolocation in a native rider app (kept simulated here).
- Store photos and signatures in object storage instead of inline data URLs.
