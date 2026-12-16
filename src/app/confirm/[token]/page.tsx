import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { loadCheck } from "@/lib/assistant/confirm";
import { voiceEnabled } from "@/lib/assistant/voice";
import { CustomerCheck } from "@/components/assistant/customer-check";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Confirm your delivery | Blue Dart", robots: { index: false }, referrer: "no-referrer" };

// Opened by a customer from WhatsApp. The signed token in the address is the only credential.
export default async function ConfirmPage({ params }: PageProps<"/confirm/[token]">) {
  const { token: raw } = await params;
  const token = decodeURIComponent(raw);
  const p = await loadCheck(token);
  const answered = p !== null && p.state !== "PENDING";
  return (
    <div className="mx-auto w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
      <div className="flex items-center gap-2.5">
        <span className="grid size-9 place-items-center rounded-lg bg-emerald-500 text-white"><ShieldCheck className="size-5" /></span>
        <span className="font-display text-lg font-semibold">Blue Dart delivery check</span>
      </div>
      {!p || answered ? (
        <p className="mt-5 text-slate-700">{answered ? "Thank you. This shipment has already been answered." : "This link is invalid or has expired. Reply to the WhatsApp message instead."}</p>
      ) : (
        <>
          <p className="mt-5 text-sm text-slate-500">{p.item}, shipment {p.awb}</p>
          <h1 className="mt-1 font-display text-2xl font-semibold text-slate-900">{p.question}</h1>
          <CustomerCheck token={token} claim={p.claim} voice={voiceEnabled()} />
        </>
      )}
      <p className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500">Blue Dart never asks for an OTP, card or bank details here.</p>
    </div>
  );
}
