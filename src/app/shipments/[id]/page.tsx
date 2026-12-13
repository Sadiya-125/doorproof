import { notFound } from "next/navigation";
import { loadShipmentDetail } from "@/lib/data";
import { getSession } from "@/lib/auth";
import { CaseView } from "@/components/case-view";
export const dynamic = "force-dynamic";
export default async function ShipmentPage({ params }: PageProps<"/shipments/[id]">) {
  const { id } = await params;
  const [d, s] = await Promise.all([loadShipmentDetail(id), getSession()]);
  if (!d) notFound();
  return <CaseView d={d} canAct={s?.role === "admin" || s?.role === "supervisor"} />;
}
