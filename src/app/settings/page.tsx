import { requirePage, clerkEnabled, isOwner } from "@/lib/auth";
import { listTeam } from "@/lib/team";
import { ROLE_INFO } from "@/lib/roles";
import { TeamRoles } from "@/components/team-roles";
import { dbMode } from "@/lib/db";
import { twilioMode } from "@/lib/comm";
import { chatEnabled, chatModelId } from "@/lib/assistant/model";
import { neonMcpEnabled } from "@/lib/assistant/neon-mcp";
import { voiceEnabled } from "@/lib/assistant/voice";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RoleSwitcher, ResetDataset } from "@/components/settings-controls";
export const dynamic = "force-dynamic";

export default async function Settings() {
  const s = await requirePage("/settings");
  const isAdmin = s.role === "admin";
  const team = isAdmin && s.mode === "clerk" ? await listTeam().catch((e) => { console.error("team", e); return null; }) : [];
  const rows = [
    { name: "Database", ok: dbMode === "neon", live: "Neon PostgreSQL via DATABASE_URL", sim: "In-memory Postgres (PGlite) inside each server instance. Records created here can disappear on a cold start and are not shared between instances. Set DATABASE_URL for persistent storage.", env: "DATABASE_URL" },
    { name: "Authentication", ok: clerkEnabled, live: "Clerk sign-in. People choose a role the first time; administrators need approval.", sim: "Clerk is not configured: there is no sign-in, and the role is chosen below. Not production authentication.", env: "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY, ADMIN_USER_IDS" },
    { name: "WhatsApp", ok: twilioMode === "live", live: `Twilio WhatsApp. Inbound replies: POST /api/twilio/whatsapp.${process.env.TWILIO_TEST_RECIPIENT ? " Messages for seeded customers go to the configured test number." : ""}`, sim: "Simulated: messages are written to the communication log, nothing is sent.", env: "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_NUMBER (or TWILIO_PHONE_NUMBER), TWILIO_TEST_RECIPIENT" },
    { name: "Maps", ok: !!process.env.NEXT_PUBLIC_MAPTILER_KEY, live: `MapTiler streets and satellite tiles${process.env.NEXT_PUBLIC_LOCATIONIQ_API_KEY ? ", LocationIQ address search" : ""}.`, sim: "OpenStreetMap tiles without search.", env: "NEXT_PUBLIC_MAPTILER_KEY, NEXT_PUBLIC_LOCATIONIQ_API_KEY" },
    { name: "Assistant chat", ok: chatEnabled(), off: "Off", live: `Google Gemini (${chatModelId()}). Every change waits for confirmation on screen.`, sim: "Not connected. Add a Gemini API key to turn on chat.", env: "GEMINI_API_KEY, ASSISTANT_SECRET, ASSISTANT_MODEL (optional)" },
    { name: "Neon MCP", ok: neonMcpEnabled, off: "Off", live: `The assistant reads the database as a read-only Postgres role. ${s.dbWrite ? "Your account may also change riders, customers and shipment assignment." : "Your account may read but not change data."} Nobody can use it to edit status, evidence or the ledger.`, sim: "Not connected. The assistant uses its built-in tools only.", env: "NEON_API_KEY, NEON_PROJECT_ID" },
    { name: "Voice", ok: voiceEnabled(), off: "Off", live: "Vapi web calls for staff and riders, and for customers answering a delivery check. Calls need credit on the Vapi account.", sim: "Not connected. Add your Vapi public key, from dashboard.vapi.ai under API keys, then redeploy.", env: "NEXT_PUBLIC_VAPI_WEB_TOKEN, ASSISTANT_SECRET" },
  ];
  return (
    <div className="dp-rise space-y-4">
      <PageHeader title="Settings" subtitle={isAdmin ? "Roles, integrations and dataset." : "Your access in DoorProof."} />
      <Card><CardHeader><CardTitle>Your role: {ROLE_INFO[s.role].label}</CardTitle><CardDescription>{s.mode === "local" ? "Local role mode: sign-in is not configured. Choose the role to act as; server routes still enforce it." : isAdmin ? (isOwner(s.actor.replace("user:", "")) ? "Owner account: only ADMIN_USER_IDS can change this." : "Another administrator can change your role.") : "An administrator can change your role."}</CardDescription></CardHeader>
        <CardContent>{s.mode === "local" ? <RoleSwitcher current={s.role} /> : <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{ROLE_INFO[s.role].can.map((c) => <li key={c}>{c}</li>)}</ul>}</CardContent></Card>
      {isAdmin && s.mode === "clerk" ? (
        <Card id="team"><CardHeader><CardTitle>Team and roles</CardTitle><CardDescription>Approve administrators and change what people can do. Every change is recorded in TrustTrace.</CardDescription></CardHeader>
          <CardContent>{team ? <TeamRoles members={team.map((m) => ({ id: m.id, name: m.name, email: m.email, role: m.role, adminRequested: m.adminRequested, self: s.actor === `user:${m.id}`, owner: isOwner(m.id) }))} /> : <p className="text-sm text-red-700">The team list could not be loaded from Clerk. Refresh to try again.</p>}</CardContent></Card>
      ) : null}
      {isAdmin ? <>
      <Card><CardHeader><CardTitle>Integrations</CardTitle><CardDescription>Set these environment variables in Vercel to switch from simulation to live services. Secrets stay server-side.</CardDescription></CardHeader>
        <CardContent className="divide-y divide-slate-100">
          {rows.map((r) => (
            <div key={r.name} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
              <div className="min-w-0 flex-1 basis-64"><div className="font-medium">{r.name}</div><div className="text-slate-600">{r.ok ? r.live : r.sim}</div><div className="font-mono text-xs text-slate-400">{r.env}</div></div>
              <Badge tone={r.ok ? "green" : "amber"}>{r.ok ? "Live" : "off" in r ? r.off : "Simulation"}</Badge>
            </div>
          ))}
        </CardContent></Card>
      <Card><CardHeader><CardTitle>Dataset</CardTitle><CardDescription>Reset every shipment, verification and ledger record to the starting state.</CardDescription></CardHeader>
        <CardContent><ResetDataset /></CardContent></Card>
      </> : null}
    </div>
  );
}
