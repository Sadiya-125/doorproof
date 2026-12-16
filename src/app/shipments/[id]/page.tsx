import { notFound } from "next/navigation";
import { loadShipmentDetail } from "@/lib/data";
import { requirePage } from "@/lib/auth";
import { CaseView } from "@/components/case-view";
export const dynamic = "force-dynamic";
export default async function ShipmentPage({ params }: PageProps<"/shipments/[id]">) {
  const { id } = await params;
  await requirePage("/shipments");
  const d = await loadShipmentDetail(id);
  if (!d) notFound();
  return <CaseView d={d} />;
}
