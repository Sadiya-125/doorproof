import { getSession, clerkEnabled } from "@/lib/auth";
import { homeFor, ROLE_INFO } from "@/lib/roles";
import { dbMode } from "@/lib/db";
import { twilioMode } from "@/lib/comm";
import { Nav } from "./nav";
import { ShieldCheck } from "lucide-react";
import { getDb } from "@/lib/db";
import { investigations, verificationResults } from "@/lib/db/schema";
import { count, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { AssistantDock } from "./assistant/dock";
import { chatEnabled } from "@/lib/assistant/model";
import { voiceEnabled } from "@/lib/assistant/voice";

export async function AppShell({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  // Signed out, or no role chosen yet: sign-in, the role picker and customer links render without the app chrome or data.
  if (!session) return <main className="grid min-h-[calc(100dvh-var(--made-by-h))] place-items-center bg-gradient-to-br from-blue-900 to-blue-700 p-6">{children}</main>;
  const db = await getDb();
  const [[{ inv }], [{ ver }]] = await Promise.all([
    db.select({ inv: count() }).from(investigations).where(inArray(investigations.status, ["OPEN", "REVERIFY_REQUESTED"])),
    db.select({ ver: count() }).from(verificationResults).where(eq(verificationResults.customerConfirmation, "PENDING")),
  ]);
  const openExceptions = Number(inv) + Number(ver);
  let userButton: React.ReactNode = null;
  if (clerkEnabled) {
    const { UserButton } = await import("@clerk/nextjs");
    userButton = <UserButton />;
  }
  return (
    <div className="flex min-h-[calc(100dvh-var(--made-by-h))]">
      <aside className="sticky top-0 hidden h-[calc(100dvh-var(--made-by-h))] w-60 shrink-0 flex-col bg-gradient-to-b from-blue-900 to-blue-950 text-blue-100 md:flex">
        <Link href={homeFor(session.role)} className="flex items-center gap-2.5 px-5 py-5">
          <span className="grid size-8 place-items-center rounded-lg bg-emerald-500 text-white"><ShieldCheck className="size-5" /></span>
          <span>
            <span className="block font-display text-lg font-semibold leading-tight text-white">DoorProof</span>
            <span className="block text-[11px] text-blue-200">for Blue Dart</span>
          </span>
        </Link>
        <Nav role={session.role} openExceptions={openExceptions} />
        <div className="mt-auto border-t border-white/10 p-4 text-xs">
          <div className="text-blue-200">Signed in as</div>
          <div className="mt-0.5 flex items-center justify-between gap-2 text-white">{session.name} {userButton}</div>
          <div className="mt-1 text-blue-200">{ROLE_INFO[session.role].label}</div>
          {/* Only shown when an integration is not connected, so simulated parts are never mistaken for live ones. */}
          {twilioMode === "simulated" || dbMode === "embedded" ? <div className="mt-3 space-y-0.5 text-[11px] text-blue-300">
            {twilioMode === "simulated" ? <div>WhatsApp: simulated</div> : null}
            {dbMode === "embedded" ? <div>Storage: in-memory</div> : null}
          </div> : null}
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="md:hidden"><Nav role={session.role} mobile openExceptions={openExceptions} /></div>
        <main className="flex-1 px-4 pb-24 pt-6 md:px-8">{children}</main>
      </div>
      <AssistantDock role={session.role} chatReady={chatEnabled()} voiceReady={voiceEnabled()} />
    </div>
  );
}
