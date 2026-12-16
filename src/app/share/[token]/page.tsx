import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { ShareLocation } from "@/components/share-location";
import { readShare } from "@/lib/share";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Share your location | Blue Dart", robots: { index: false }, referrer: "no-referrer" };

// Opened by a customer from WhatsApp. The signed token in the address is the only credential.
export default async function SharePage({ params }: PageProps<"/share/[token]">) {
  const token = decodeURIComponent((await params).token);
  const s = await readShare(token);
  return (
    <div className="mx-auto w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
      <div className="flex items-center gap-2.5">
        <span className="grid size-9 place-items-center rounded-lg bg-emerald-500 text-white"><ShieldCheck className="size-5" /></span>
        <span className="font-display text-lg font-semibold">Blue Dart delivery</span>
      </div>
      {!s?.open ? <p className="mt-5 text-slate-700">{s ? "This delivery is finished, so your location is no longer needed." : "This link is invalid or has expired. Send your location in the WhatsApp chat instead."}</p> : (
        <>
          <p className="mt-5 text-sm text-slate-500">{s.item}, shipment {s.awb}</p>
          <h1 className="mt-1 font-display text-2xl font-semibold text-slate-900">Not at home? We&apos;ll come to you.</h1>
          <p className="mt-2 text-sm text-slate-600">Share where you are and your delivery partner can hand over the parcel there.</p>
          <ShareLocation token={token} />
        </>
      )}
      <p className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500">Only your delivery partner and Blue Dart operations can see your location. Your latest position counts for 15 minutes and is deleted when you press Stop or the delivery is finished. The place where you were met is kept as proof of delivery. Blue Dart never asks for card or bank details here.</p>
    </div>
  );
}
