import { getSession, clerkEnabled } from "@/lib/auth";
import { dbMode } from "@/lib/db";
import { twilioMode } from "@/lib/comm";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RoleSwitcher, ResetDemo } from "@/components/settings-controls";
export const dynamic = "force-dynamic";

export default async function Settings() {
  const s = await getSession();
  const rows = [
    { name: "Database", ok: dbMode === "neon", live: "Neon PostgreSQL via DATABASE_URL", sim: "Embedded in-memory Postgres (PGlite). Data resets when the server instance restarts.", env: "DATABASE_URL" },
    { name: "Authentication", ok: clerkEnabled, live: "Clerk. Role from user publicMetadata.role (admin, supervisor, rider).", sim: "Demo mode: role switcher below, no sign-in. Not production authentication.", env: "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY" },
    { name: "Messaging", ok: twilioMode === "live", live: "Twilio WhatsApp and SMS", sim: "Simulated: messages are written to the communication log, nothing is sent.", env: "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_NUMBER" },
  ];
  return (
    <div className="dp-rise space-y-4">
      <PageHeader title="Settings" subtitle="Integration status, demo role and demo data." />
      <Card><CardHeader><CardTitle>Integrations</CardTitle><CardDescription>Set these environment variables in Vercel to switch from simulation to live services. Secrets stay server-side.</CardDescription></CardHeader>
        <CardContent className="divide-y divide-slate-100">
          {rows.map((r) => (
            <div key={r.name} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
              <div><div className="font-medium">{r.name}</div><div className="text-slate-600">{r.ok ? r.live : r.sim}</div><div className="font-mono text-xs text-slate-400">{r.env}</div></div>
              <Badge tone={r.ok ? "green" : "amber"}>{r.ok ? "Live" : "Simulation"}</Badge>
            </div>
          ))}
        </CardContent></Card>
      <Card><CardHeader><CardTitle>Role</CardTitle><CardDescription>{s?.mode === "demo" ? "Demo mode role switching. Server routes enforce these roles on every action." : "Managed by Clerk."}</CardDescription></CardHeader>
        <CardContent>{s?.mode === "demo" ? <RoleSwitcher current={s.role} /> : <p className="text-sm">Signed in as {s?.name} ({s?.role}).</p>}</CardContent></Card>
      <Card><CardHeader><CardTitle>Synthetic demo data</CardTitle><CardDescription>3 hubs, 10 riders, 30 customers, 50 shipments with normal and suspicious history. All fictional.</CardDescription></CardHeader>
        <CardContent>{s?.role === "admin" ? <ResetDemo /> : <p className="text-sm text-slate-500">Administrator role required to reset data.</p>}</CardContent></Card>
    </div>
  );
}
