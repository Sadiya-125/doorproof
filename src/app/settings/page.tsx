import { getSession, clerkEnabled } from "@/lib/auth";
import { dbMode } from "@/lib/db";
import { twilioMode } from "@/lib/comm";
import { voiceMode } from "@/lib/calls";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RoleSwitcher, ResetDataset } from "@/components/settings-controls";
export const dynamic = "force-dynamic";

export default async function Settings() {
  const s = await getSession();
  const rows = [
    { name: "Database", ok: dbMode === "neon", live: "Neon PostgreSQL via DATABASE_URL", sim: "In-memory Postgres (PGlite) inside each server instance. Records created here can disappear on a cold start and are not shared between instances. Set DATABASE_URL for persistent storage.", env: "DATABASE_URL" },
    { name: "Authentication", ok: clerkEnabled, live: "Clerk. Role from user publicMetadata.role (admin, supervisor, rider).", sim: "Clerk is not configured: there is no sign-in, and the role is chosen below. Not production authentication.", env: "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY" },
    { name: "WhatsApp", ok: twilioMode === "live", live: `Twilio WhatsApp. Inbound replies: POST /api/twilio/whatsapp.${process.env.TWILIO_TEST_RECIPIENT ? " Messages for synthetic customers go to the configured test number." : ""}`, sim: "Simulated: messages are written to the communication log, nothing is sent.", env: "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_NUMBER (or TWILIO_PHONE_NUMBER), TWILIO_TEST_RECIPIENT" },
    { name: "Masked calls", ok: voiceMode === "live", live: "Twilio voice from the Blue Dart virtual number. Outcomes arrive on /api/twilio/call-status.", sim: "Simulated: the rider picks the call outcome, stored as simulated.", env: "TWILIO_VOICE_NUMBER" },
    { name: "Maps", ok: !!process.env.NEXT_PUBLIC_MAPTILER_KEY, live: `MapTiler streets and satellite tiles${process.env.NEXT_PUBLIC_LOCATIONIQ_API_KEY ? ", LocationIQ address search" : ""}.`, sim: "OpenStreetMap tiles without search.", env: "NEXT_PUBLIC_MAPTILER_KEY, NEXT_PUBLIC_LOCATIONIQ_API_KEY" },
  ];
  return (
    <div className="dp-rise space-y-4">
      <PageHeader title="Settings" subtitle="Integration status, access role and dataset." />
      <Card><CardHeader><CardTitle>Integrations</CardTitle><CardDescription>Set these environment variables in Vercel to switch from simulation to live services. Secrets stay server-side.</CardDescription></CardHeader>
        <CardContent className="divide-y divide-slate-100">
          {rows.map((r) => (
            <div key={r.name} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
              <div><div className="font-medium">{r.name}</div><div className="text-slate-600">{r.ok ? r.live : r.sim}</div><div className="font-mono text-xs text-slate-400">{r.env}</div></div>
              <Badge tone={r.ok ? "green" : "amber"}>{r.ok ? "Live" : "Simulation"}</Badge>
            </div>
          ))}
        </CardContent></Card>
      <Card><CardHeader><CardTitle>Access role</CardTitle><CardDescription>{s?.mode === "local" ? "Choose the role to act as. Server routes enforce it on every action." : "Managed by Clerk."}</CardDescription></CardHeader>
        <CardContent>{s?.mode === "local" ? <RoleSwitcher current={s.role} /> : <p className="text-sm">Signed in as {s?.name} ({s?.role}).</p>}</CardContent></Card>
      <Card><CardHeader><CardTitle>Synthetic dataset</CardTitle><CardDescription>3 hubs, 10 riders, 30 customers, 50 shipments with normal and suspicious history. All fictional.</CardDescription></CardHeader>
        <CardContent>{s?.role === "admin" ? <ResetDataset /> : <p className="text-sm text-slate-500">Administrator role required to reset the dataset.</p>}</CardContent></Card>
    </div>
  );
}
