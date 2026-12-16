import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { clerkEnabled, getAccount } from "@/lib/auth";
import { homeFor } from "@/lib/roles";
import { RolePicker } from "@/components/role-picker";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Choose your role | DoorProof" };

// Shown once, right after the first sign-in. Nothing else opens until a role is set.
export default async function Welcome() {
  const a = await getAccount();
  if (!a) redirect("/sign-in");
  if (a.role) redirect(homeFor(a.role));
  let signOut: React.ReactNode = null;
  if (clerkEnabled) {
    const { SignOutButton } = await import("@clerk/nextjs");
    signOut = <SignOutButton><button type="button" className="cursor-pointer underline underline-offset-2">Use a different account</button></SignOutButton>;
  }
  return (
    <div className="dp-rise w-full max-w-5xl">
      <div className="mb-8 text-center text-white">
        <span className="mx-auto grid size-11 place-items-center rounded-xl bg-emerald-500"><ShieldCheck className="size-6" /></span>
        <h1 className="mt-4 font-display text-3xl font-semibold">{a.mode === "clerk" ? `Welcome, ${a.name.split(" ")[0]}` : "Welcome to DoorProof"}</h1>
        <p className="mt-1.5 text-blue-100">{a.adminRequested ? "Your administrator request is waiting for approval." : "What do you do at Blue Dart? This sets what you can see and change."}</p>
      </div>
      <RolePicker adminNeedsApproval={!a.owner} requested={a.adminRequested} />
      <p className="mt-6 text-center text-sm text-blue-100">{a.mode === "clerk" ? <>Signed in as {a.email ?? a.name}. {signOut}</> : "Local role mode: sign-in is not configured, so this is not production authentication."}</p>
    </div>
  );
}
