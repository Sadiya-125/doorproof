import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { investigations } from "@/lib/db/schema";
import { loadShipmentDetail } from "@/lib/data";
import { requirePage } from "@/lib/auth";
import { CaseView } from "@/components/case-view";
export const dynamic = "force-dynamic";
export default async function InvestigationPage({ params }: PageProps<"/investigations/[id]">) {
  await requirePage("/investigations");
  const { id } = await params;
  const db = await getDb();
  const [inv] = await db.select().from(investigations).where(eq(investigations.id, id));
  if (!inv) notFound();
  const d = await loadShipmentDetail(inv.shipmentId);
  if (!d) notFound();
  return <CaseView d={d} focusInvestigationId={id} />;
}
