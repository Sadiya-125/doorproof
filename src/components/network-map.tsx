"use client";
import { MapView, decisionColor, type MapPoint } from "@/components/maps";

export function NetworkMap({ hubs, attempts }: { hubs: { name: string; lat: number; lng: number; open: number }[]; attempts: { lat: number; lng: number; decision: string; shipmentId: string }[] }) {
  const points: MapPoint[] = [
    ...attempts.map((a) => ({ lat: a.lat, lng: a.lng, color: decisionColor(a.decision), title: `${a.shipmentId}: ${a.decision}`, size: 5, href: `/shipments/${a.shipmentId}` })),
    ...hubs.map((h) => ({ lat: h.lat, lng: h.lng, color: "#032e56", title: `${h.name} · ${h.open} open exceptions`, size: 9 })),
  ];
  return <MapView label="Network map of hubs and status checks" center={{ lat: 21.5, lng: 77.5 }} zoom={4} height={340} points={points} searchable />;
}
