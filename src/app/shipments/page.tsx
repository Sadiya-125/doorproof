import { loadCore, tableRows } from "@/lib/data";
import { requirePage } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ShipmentTable } from "@/components/shipment-table";
export const dynamic = "force-dynamic";
export default async function Shipments() {
  await requirePage("/shipments");
  const d = await loadCore();
  return (
    <div className="dp-rise">
      <PageHeader title="Shipments" subtitle="Official status is only changed by verified evidence or a supervisor decision. The DoorProof column shows the verification overlay." />
      <Card><CardContent className="pt-5"><ShipmentTable rows={tableRows(d)} /></CardContent></Card>
    </div>
  );
}
