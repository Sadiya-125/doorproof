import Link from "next/link";
import { MapPin, Phone, User, MessageSquare, Hash } from "lucide-react";
import type { loadShipmentDetail } from "@/lib/data";
import { matchGeofence, type Check } from "@/lib/risk";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DecisionBadge, InvBadge, StatusBadge, VerificationBadge } from "@/components/status";
import { ChecksList, GatewayPillars, ScoreGauge } from "@/components/checks";
import { actorName } from "@/lib/actor-name";
import { InvestigationActions } from "@/components/investigation-actions";
import { buttonVariants } from "@/components/ui/button";
import { ClaimBadge } from "@/components/status";
import { CaseMap } from "@/components/case-map";
import { fmtDist, fmtInr, fmtTime } from "@/lib/utils";
import { explainTwilioStatus } from "@/lib/comm";

type Detail = NonNullable<Awaited<ReturnType<typeof loadShipmentDetail>>>;

export function CaseView({ d, focusInvestigationId }: { d: Detail; focusInvestigationId?: string }) {
  const inv = d.investigations.find((i) => i.id === focusInvestigationId) ?? d.investigations[0];
  const focusAttempt = inv ? d.attempts.find((a) => a.id === inv.attemptId) : d.attempts[0];
  const focusVer = focusAttempt ? d.verifications.find((v) => v.attemptId === focusAttempt.id) : undefined;
  const open = inv && (inv.status === "OPEN" || inv.status === "REVERIFY_REQUESTED");
  return (
    <div className="dp-rise space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="font-display text-2xl font-semibold">{d.shipment.id}</h1>
        <span className="text-sm text-slate-500">{d.shipment.awb}</span>
        <StatusBadge s={d.shipment.status} />
        {/* While a case is open its badge already says where the shipment stands, so the verification badge would repeat it. */}
        {inv && open ? <InvBadge s={inv.status} /> : <><VerificationBadge s={d.shipment.verificationState} />{inv ? <InvBadge s={inv.status} /> : null}</>}
        {focusAttempt ? <ClaimBadge c={focusAttempt.claimedStatus} /> : null}
        <div className="ml-auto flex gap-2">
          {d.shipment.status === "OUT_FOR_DELIVERY" ? <Link href={`/rider?shipment=${d.shipment.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>Open in Rider App</Link> : null}
          <Link href={`/trusttrace?shipment=${d.shipment.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>View TrustTrace</Link>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="order-2 space-y-4 lg:order-1">
        <Card><CardHeader><CardTitle>Shipment and parties</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="text-slate-500">{d.shipment.description} · {fmtInr(d.shipment.valueInr)}</div>
            <div className="flex gap-2"><User className="mt-0.5 size-4 text-slate-400" /><div><div className="font-medium">{d.customer.name}</div><div className="text-xs text-slate-500">Customer · {d.customer.disputes} past disputes</div></div></div>
            <div className="flex gap-2"><MapPin className="mt-0.5 size-4 text-slate-400" /><div className="text-slate-700">{d.customer.address}<div className="text-xs text-slate-500">{d.customer.lat.toFixed(5)}, {d.customer.lng.toFixed(5)}</div></div></div>
            <div className="flex gap-2"><Phone className="mt-0.5 size-4 text-slate-400" /><span>{d.customer.phone}</span></div>
            <div className="border-t border-slate-100 pt-2"><span className="font-medium">{d.rider.name}</span> <span className="text-xs text-slate-500">({d.rider.id}, {d.rider.vehicle}, {d.rider.hub})</span></div>
          </CardContent></Card>
          <Card><CardHeader><CardTitle>Verification history</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {d.verifications.map((v) => {
                const a = d.attempts.find((x) => x.id === v.attemptId);
                return <div key={v.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-2.5 text-sm"><div><div className="font-medium">{fmtTime(v.createdAt)}</div><div className="text-xs text-slate-500">{a?.claimedStatus === "UNDELIVERED" ? "Undelivered" : "Delivered"} claim · {a ? (a.customerDistanceM !== null && matchGeofence(a.distanceM, a.customerDistanceM).nearest === "customer" ? `${fmtDist(a.customerDistanceM)} from the customer` : `${fmtDist(a.distanceM)} from the address`) : ""} · {a?.claimedStatus === "UNDELIVERED" ? (a.callId ? "doorstep WhatsApp sent" : "no doorstep contact") : `OTP ${a?.otpValid ? "verified" : a?.otpProvided ? "mismatch" : "missing"}`} · {a?.proofType ? a.proofType.replace("+", " and ") : "no proof"}</div></div><div className="flex items-center gap-2"><span className="tabular-nums text-xs">{v.riskScore}</span><DecisionBadge d={v.decision} /></div></div>;
              })}
              {d.verifications.length === 0 ? <p className="text-sm text-slate-500">No attempts yet.</p> : null}
            </CardContent></Card>
          <Card><CardHeader><CardTitle>Communication log</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {d.comms.map((m) => {
                const failed = /failed|undelivered/.test(m.status);
                const tone = m.mode !== "live" ? "slate" : failed ? "red" : /delivered|read/.test(m.status) ? "green" : "blue";
                const label = m.mode !== "live" ? "simulated" : failed ? "Not delivered" : m.status.replace(/-/g, " ");
                const problem = m.mode === "live" ? explainTwilioStatus(m.status) : null;
                return (
                  <div key={m.id} className="rounded-lg border border-slate-100 p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-600"><MessageSquare className="size-3.5 text-slate-400" />{m.channel}</span>
                      <Badge tone={tone}>{label}</Badge>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">To {m.recipient} · {fmtTime(m.createdAt)}</div>
                    <p className="mt-1.5 break-words text-slate-700">{m.body}</p>
                    {problem ? <p className="mt-1.5 rounded-md bg-red-50 px-2 py-1 text-xs text-red-700">{problem}</p> : null}
                  </div>
                );
              })}
              {d.comms.length === 0 ? <p className="text-sm text-slate-500">No messages.</p> : null}
            </CardContent></Card>
        </div>

        <Card className="order-1 lg:order-2 lg:col-span-2"><CardHeader><CardTitle>Evidence under review</CardTitle><CardDescription>{focusAttempt ? `Attempt ${focusAttempt.id} · ${fmtTime(focusAttempt.createdAt)}` : "No delivery attempts yet"}</CardDescription></CardHeader>
          <CardContent>
            {focusAttempt && focusVer ? (() => {
              const undelivered = focusAttempt.claimedStatus === "UNDELIVERED";
              const fence = matchGeofence(focusAttempt.distanceM, focusAttempt.customerDistanceM);
              const call = d.calls.find((x) => x.id === focusAttempt.callId);
              const tone = focusVer.decision === "GREEN" ? "bg-emerald-50" : focusVer.decision === "AMBER" ? "bg-amber-50" : "bg-red-50";
              const images = [
                focusAttempt.photoData ? { src: focusAttempt.photoData, label: undelivered ? "Doorstep photo" : "Handover photo", contain: false } : null,
                focusAttempt.signatureData ? { src: focusAttempt.signatureData, label: "Customer signature", contain: true } : null,
              ].filter((x): x is { src: string; label: string; contain: boolean } => !!x);
              const confirmation = focusVer.customerConfirmation === "PENDING" ? "Awaiting customer reply" : focusVer.customerConfirmation === "CONFIRMED" ? "Customer said YES" : focusVer.customerConfirmation === "DENIED" ? "Customer said NO" : null;
              const details = [
                <span key="id" className="font-normal text-slate-700">{actorName(focusAttempt.submittedBy, d.names)}</span>,
                <span key="geo">{fmtDist(fence.nearestM)} from {fence.nearest === "customer" ? "the customer" : "the address"} <span className="font-normal text-slate-500">{focusAttempt.locationSource === "device" ? `device GPS${focusAttempt.gpsAccuracyM != null ? ` ±${focusAttempt.gpsAccuracyM} m` : ""}` : "simulated location"}</span></span>,
                <span key="cust">{undelivered ? (!call ? "No doorstep WhatsApp" : call.outcome === "replied" ? `Replied in ${call.talkSeconds}s` : call.outcome === "failed" ? "WhatsApp not delivered" : "WhatsApp sent, no reply") : focusAttempt.otpValid ? "OTP verified" : focusAttempt.otpProvided ? "Wrong OTP" : "No OTP"}{confirmation ? <span className="block font-normal text-slate-600">{confirmation}</span> : null}</span>,
                images.length ? (
                  <span key="ev" className="flex gap-2">
                    {images.map((im) => (
                      <a key={im.label} href="#proof-images" title={im.label} className="block overflow-hidden rounded-md border border-slate-200 bg-white">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={im.src} alt={im.label} className={`h-14 w-20 ${im.contain ? "object-contain p-1" : "object-cover"}`} />
                      </a>
                    ))}
                  </span>
                ) : <span key="ev" className="font-normal text-slate-600">{focusAttempt.photoRef || focusAttempt.signatureRef ? "No image kept, only its fingerprint" : "No photo or signature"}</span>,
              ];
              return (
                <div className="space-y-4">
                  <div className={`flex flex-wrap items-center gap-4 rounded-xl p-4 ${tone}`}>
                    <ScoreGauge score={focusVer.riskScore} decision={focusVer.decision} />
                    <div className="min-w-56 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2"><DecisionBadge d={focusVer.decision} /><span className="text-sm text-slate-600">{undelivered ? `Undelivered claim${focusAttempt.undeliveredReason ? `: ${focusAttempt.undeliveredReason}` : ""}` : "Delivered claim"}</span></div>
                      <p className="text-sm text-slate-800">{focusVer.nextAction}</p>
                    </div>
                  </div>
                  <GatewayPillars checks={focusVer.checks as Check[]} details={details} />
                  <CaseMap dest={{ lat: d.customer.lat, lng: d.customer.lng }} rider={{ lat: focusAttempt.lat, lng: focusAttempt.lng }} addressM={focusAttempt.distanceM}
                    customer={focusAttempt.customerDistanceM !== null && focusAttempt.customerLat !== null && focusAttempt.customerLng !== null ? { lat: focusAttempt.customerLat, lng: focusAttempt.customerLng, distanceM: focusAttempt.customerDistanceM, source: focusAttempt.customerLocationSource ?? "device" } : null} decision={focusVer.decision} simulated={focusAttempt.locationSource !== "device"} />
                  {images.length ? (
                    <div id="proof-images" className={`grid scroll-mt-4 gap-3 ${images.length > 1 ? "sm:grid-cols-2" : ""}`}>
                      {images.map((im) => (
                        <figure key={im.label} className="overflow-hidden rounded-lg border border-slate-200">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={im.src} alt={`${im.label} captured at the door`} className={`h-56 w-full bg-slate-50 ${im.contain ? "object-contain p-3" : "object-cover"}`} />
                          <figcaption className="border-t border-slate-100 px-3 py-1.5 text-xs text-slate-500">{im.label}</figcaption>
                        </figure>
                      ))}
                    </div>
                  ) : null}
                  <ChecksList checks={focusVer.checks as Check[]} />
                </div>
              );
            })() : <p className="text-sm text-slate-500">Nothing to review.</p>}
          </CardContent></Card>
      </div>

      {inv ? (
        <Card><CardHeader><CardTitle>Supervisor decision</CardTitle><CardDescription>Every action updates the shipment, the investigation and the TrustTrace ledger.</CardDescription></CardHeader>
          <CardContent>
            {open ? <InvestigationActions id={inv.id} />
              : <p className="text-sm text-slate-700">Closed as <InvBadge s={inv.status} /> by {actorName(inv.resolvedBy, d.names)}{inv.resolution ? `: ${inv.resolution}` : ""}</p>}
            {inv.status === "REVERIFY_REQUESTED" ? <p className="mt-2 text-xs text-blue-800">Re-verification requested. The rider can submit a new status from the Rider App; the case stays open until a supervisor closes it.</p> : null}
          </CardContent></Card>
      ) : null}

      <div>
        <Card><CardHeader><CardTitle>Investigation timeline</CardTitle><CardDescription>Hash-chained TrustTrace events for this shipment</CardDescription></CardHeader>
          <CardContent>
            <ol className="relative space-y-3 border-l border-slate-200 pl-4">
              {d.events.map((e) => {
                const p = e.payload as Record<string, unknown>;
                return (
                  <li key={e.seq} className="relative">
                    <span className={`absolute -left-[21px] top-1.5 size-2.5 rounded-full ${p.decision === "RED" ? "bg-red-500" : p.decision === "AMBER" ? "bg-amber-500" : p.decision === "GREEN" ? "bg-emerald-500" : "bg-slate-400"}`} />
                    <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-medium">{e.eventType.replaceAll("_", " ")}</span>{typeof p.decision === "string" ? <DecisionBadge d={p.decision} /> : null}<span className="text-xs text-slate-500">{fmtTime(e.createdAt)} · {actorName(e.actor, d.names)}</span></div>
                    {typeof p.explanation === "string" ? <div className="text-xs text-slate-500">{p.explanation}</div> : null}
                    {typeof p.note === "string" ? <div className="text-xs text-slate-500">Note: {p.note}</div> : null}
                    <div className="mt-0.5 flex items-center gap-1 font-mono text-[10px] text-slate-400"><Hash className="size-3" />#{e.seq} {e.hash.slice(0, 20)}…</div>
                  </li>
                );
              })}
              {d.events.length === 0 ? <li className="text-sm text-slate-500">No events yet.</li> : null}
            </ol>
          </CardContent></Card>
      </div>
    </div>
  );
}

