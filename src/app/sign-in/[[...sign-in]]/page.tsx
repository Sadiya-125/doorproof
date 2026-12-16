import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { clerkEnabled } from "@/lib/auth";

export const metadata = { title: "Sign in | DoorProof" };

export default async function SignInPage() {
  if (!clerkEnabled) notFound();
  const { SignIn } = await import("@clerk/nextjs");
  return (
    <div className="flex flex-col items-center gap-6">
      <div className="flex items-center gap-2.5 text-white">
        <span className="grid size-10 place-items-center rounded-xl bg-emerald-500"><ShieldCheck className="size-6" /></span>
        <span><span className="block font-display text-2xl font-semibold leading-tight">DoorProof</span><span className="block text-xs text-blue-100">for Blue Dart operations</span></span>
      </div>
      <SignIn routing="path" path="/sign-in" withSignUp fallbackRedirectUrl="/" signUpForceRedirectUrl="/welcome" />
    </div>
  );
}
