import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { investigations } from "@/lib/db/schema";
import { loadShipmentDetail } from "@/lib/data";
import { getSession } from "@/lib/auth";
import { CaseView } from "@/components/case-view";
export const dynamic = "force-dynamic";
export default async function InvestigationPage({ params }: PageProps<"/investigations/[id]">) {
  const { id } = await params;
  const db = await getDb();
  const [inv] = await db.select().from(investigations).where(eq(investigations.id, id));
  if (!inv) notFound();
  const [d, s] = await Promise.all([loadShipmentDetail(inv.shipmentId), getSession()]);
  if (!d) notFound();
  return <CaseView d={d} focusInvestigationId={id} canAct={s?.role === "admin" || s?.role === "supervisor"} />;
}
