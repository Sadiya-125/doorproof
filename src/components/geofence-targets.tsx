import type React from "react";
import { CheckCircle2, Circle, Home, UserRound, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtMetres, GEOFENCE_M, matchGeofence } from "@/lib/risk";

/**
 * The either-or rule, shown as its two halves: within 100 m of the delivery address, or within 100 m of
 * the customer wherever they are. One is enough.
 */
export function GeofenceTargets({ addressM, customerM, customerNote, customerEmpty = "Not shared", children }: {
  /** Null until the rider's position is known. */
  addressM: number | null;
  /** Null when the customer has not shared a usable location. */
  customerM: number | null;
  customerNote: React.ReactNode;
  /** Shown instead of a distance when customerM is null. */
  customerEmpty?: string;
  /** Extra controls inside the customer tile. */
  children?: React.ReactNode;
}) {
  const by = addressM === null ? null : matchGeofence(addressM, customerM).by;
  const tiles = [
    { key: "address", icon: Home, title: "At the address", metres: addressM, empty: "Not located", ok: addressM !== null && addressM <= GEOFENCE_M, note: "The address on the shipment" as React.ReactNode, extra: null as React.ReactNode },
    { key: "customer", icon: UserRound, title: "With the customer", metres: customerM, empty: customerEmpty, ok: customerM !== null && customerM <= GEOFENCE_M, note: customerNote, extra: children },
  ];
  return (
    <div className="grid items-stretch gap-2 sm:grid-cols-[1fr_auto_1fr]">
        {tiles.map((t, i) => (
          <div key={t.key} className="contents">
            {i ? <span aria-hidden className="self-center text-center text-sm font-medium text-slate-500">or</span> : null}
            <div className={cn("flex flex-col rounded-lg border p-3", t.ok ? "border-emerald-300 bg-emerald-50" : "border-slate-200 bg-white")}>
              <div className="flex items-center justify-between gap-2 text-sm font-medium text-slate-900">
                <span className="flex items-center gap-1.5"><t.icon className={cn("size-4", t.ok ? "text-emerald-700" : "text-blue-700")} />{t.title}</span>
                {t.ok ? <CheckCircle2 aria-label="In range" className="size-5 text-emerald-600" /> : t.metres === null ? <Circle aria-hidden className="size-5 text-slate-300" /> : <XCircle aria-label="Out of range" className={cn("size-5", by ? "text-slate-300" : "text-red-500")} />}
              </div>
              <div className={cn("mt-1 font-display text-2xl font-semibold tabular-nums", t.ok ? "text-emerald-700" : t.metres === null ? "text-slate-400" : "text-slate-800")}>{t.metres === null ? t.empty : fmtMetres(t.metres)}</div>
              <div className="mt-0.5 text-xs text-slate-600">{t.note}</div>
              {t.extra ? <div className="mt-auto pt-2.5">{t.extra}</div> : null}
            </div>
          </div>
        ))}
    </div>
  );
}
