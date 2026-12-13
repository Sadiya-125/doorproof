import { getSession, clerkEnabled } from "@/lib/auth";
import { dbMode } from "@/lib/db";
import { twilioMode } from "@/lib/comm";
import { Nav } from "./nav";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";

export async function AppShell({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  let userButton: React.ReactNode = null;
  if (clerkEnabled) {
    const { UserButton } = await import("@clerk/nextjs");
    userButton = <UserButton />;
  }
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-[#0b1630] text-slate-300 md:flex">
        <Link href="/" className="flex items-center gap-2.5 px-5 py-5">
          <span className="grid size-8 place-items-center rounded-lg bg-emerald-500/15 text-emerald-400"><ShieldCheck className="size-5" /></span>
          <span>
            <span className="block font-display text-lg font-semibold leading-tight text-white">DoorProof</span>
            <span className="block text-[11px] text-slate-400">Delivery trust layer</span>
          </span>
        </Link>
        <Nav role={session?.role ?? "admin"} />
        <div className="mt-auto border-t border-white/10 p-4 text-xs">
          <div className="text-slate-400">Signed in as</div>
          <div className="mt-0.5 flex items-center justify-between gap-2 text-white">{session?.name ?? "Guest"} {userButton}</div>
          <div className="mt-1 capitalize text-slate-400">Role: {session?.role ?? "none"}</div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-900 md:px-8">
          {session?.mode === "demo" ? <strong>Demo mode: role switching without authentication (not production auth). </strong> : null}
          {dbMode === "embedded" ? "Database: embedded in-memory Postgres (resets on cold start). " : "Database: Neon PostgreSQL. "}
          {twilioMode === "simulated" ? "Twilio messages are simulated. " : "Twilio live. "}
          All people, shipments and locations are synthetic demo data. Rider locations are simulated, never real GPS.
        </div>
        <div className="md:hidden"><Nav role={session?.role ?? "admin"} mobile /></div>
        <main className="flex-1 px-4 py-6 md:px-8">{children}</main>
      </div>
    </div>
  );
}
