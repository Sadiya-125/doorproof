import Link from "next/link";
import { asc } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { auditEvents } from "@/lib/db/schema";
import { getSession } from "@/lib/auth";
import { verifyChain } from "@/lib/chain";
import { loadActorNames } from "@/lib/actors";
import { PageHeader } from "@/components/page-header";
import { TrustTraceView } from "@/components/trusttrace-view";
export const dynamic = "force-dynamic";

export default async function TrustTrace({ searchParams }: PageProps<"/trusttrace">) {
  const sp = await searchParams;
  const db = await getDb();
  const [rows, s, names] = await Promise.all([db.select().from(auditEvents).orderBy(asc(auditEvents.seq)), getSession(), loadActorNames()]);
  const result = verifyChain(rows);
  const events = rows.map((r) => ({ seq: r.seq, eventType: r.eventType, shipmentId: r.shipmentId, actor: r.actor, payload: r.payload as Record<string, unknown>, prevHash: r.prevHash, hash: r.hash, createdAt: r.createdAt.toISOString?.() ?? String(r.createdAt) }));
  return (
    <div className="dp-rise">
      <PageHeader title="DoorProof TrustTrace" subtitle="A tamper-evident evidence chain. Each event stores the SHA-256 hash of the previous event, so editing any stored record breaks every link after it." />
      {s?.role === "rider" ? <p className="text-sm text-slate-500">TrustTrace is available to supervisors and administrators. <Link className="underline" href="/settings">Switch role</Link>.</p>
        : <TrustTraceView events={events} initial={result} filter={typeof sp.shipment === "string" ? sp.shipment : ""} isAdmin={s?.role === "admin"} names={names} />}
    </div>
  );
}
