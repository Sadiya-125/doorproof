"use client";
import { DoorRadar, MapView, decisionColor } from "@/components/maps";

export function CaseMap({ dest, rider, decision, simulated = true }: { dest: { lat: number; lng: number }; rider: { lat: number; lng: number }; decision: string; simulated?: boolean }) {
  const col = decisionColor(decision);
  return (
    <div className="grid items-center gap-3 md:grid-cols-[1fr_auto]">
      <MapView label="Consignee address and where the status was captured" center={dest} height={220}
        points={[{ ...dest, color: "#065dac", title: "Consignee address", size: 8 }, { ...rider, color: col, title: simulated ? "Where the status was captured (simulated location)" : "Where the status was captured (device GPS)" }]}
        circles={[{ ...dest, radiusM: 150, color: "#33a44c" }]} lines={[{ from: rider, to: dest, color: col }]} />
      <DoorRadar dest={dest} rider={rider} decision={decision} size={170} />
    </div>
  );
}
