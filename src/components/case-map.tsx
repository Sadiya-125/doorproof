"use client";
import { GeofenceTargets } from "@/components/geofence-targets";
import { DoorRadar, MapView, decisionColor } from "@/components/maps";
import { GEOFENCE_M, matchGeofence } from "@/lib/risk";

type P = { lat: number; lng: number };
/** Where the status was captured, against both places it was allowed to happen. */
export function CaseMap({ dest, rider, customer, addressM, decision, simulated = true }: { dest: P; rider: P; customer: (P & { distanceM: number; source: string }) | null; addressM: number; decision: string; simulated?: boolean }) {
  const col = decisionColor(decision);
  const target = customer && matchGeofence(addressM, customer.distanceM).nearest === "customer" ? customer : dest;
  return (
    <div className="space-y-3">
      <GeofenceTargets addressM={addressM} customerM={customer?.distanceM ?? null}
        customerNote={!customer ? "The customer had not shared a location" : customer.source === "simulated" ? "Simulated customer location" : customer.source === "whatsapp" ? "Location pin sent on WhatsApp" : "Live location shared by the customer"} />
      <div className="grid items-center gap-3 md:grid-cols-[1fr_auto]">
        <MapView label="Delivery address, customer and where the status was captured" center={target} height={220}
          points={[{ lat: dest.lat, lng: dest.lng, color: "#065dac", title: "Delivery address", size: 8 }, ...(customer ? [{ lat: customer.lat, lng: customer.lng, color: "#7c3aed", title: customer.source === "simulated" ? "Customer (simulated location)" : "Customer's shared location", size: 12 }] : []), { ...rider, color: col, title: simulated ? "Where the status was captured (simulated location)" : "Where the status was captured (device GPS)" }]}
          circles={[{ lat: dest.lat, lng: dest.lng, radiusM: GEOFENCE_M, color: "#33a44c" }, ...(customer ? [{ lat: customer.lat, lng: customer.lng, radiusM: GEOFENCE_M, color: "#7c3aed" }] : [])]}
          lines={[{ from: rider, to: { lat: target.lat, lng: target.lng }, color: col }]} />
        <DoorRadar address={dest} customer={customer} rider={rider} decision={decision} size={170} />
      </div>
    </div>
  );
}
