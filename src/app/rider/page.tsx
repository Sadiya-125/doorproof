import { loadCore } from "@/lib/data";
import { requirePage } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { RiderSimulator, type SimShipment } from "@/components/rider-simulator";
export const dynamic = "force-dynamic";

export default async function RiderPage({ searchParams }: PageProps<"/rider">) {
  const sp = await searchParams;
  const s = await requirePage("/rider");
  const d = await loadCore();
  const cust = new Map(d.customers.map((c) => [c.id, c]));
  const rid = new Map(d.riders.map((r) => [r.id, r]));
  const list: SimShipment[] = d.shipments.filter((x) => x.status === "OUT_FOR_DELIVERY").sort((a, b) => Number(b.verificationState === "NONE") - Number(a.verificationState === "NONE")).map((x) => {
    const c = cust.get(x.customerId)!; const r = rid.get(x.riderId)!;
    return { id: x.id, awb: x.awb, description: x.description, status: x.status, verificationState: x.verificationState, customer: c.name, phone: c.phone, address: c.address, lat: c.lat, lng: c.lng, rider: r.name, riderId: r.id, hub: x.hub };
  });
  const initial = typeof sp.shipment === "string" ? sp.shipment : undefined;
  return (
    <div className="dp-rise">
      <PageHeader title="Rider App" subtitle="Your location, the OTP, the proof and the doorstep message are all checked before the tracking status changes." />
      <RiderSimulator key={initial ?? "default"} shipments={list} initialId={initial} staffLinks={s.role === "admin"} />
    </div>
  );
}
