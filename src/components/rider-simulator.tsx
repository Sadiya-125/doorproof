"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MapPin, LocateFixed, Home, UserRound, KeyRound, Send, Loader2, MessageCircle, Camera, PenLine, ShieldCheck, ShieldAlert, ShieldQuestion, ArrowRight, PackageCheck, PackageX, Eraser, Lock } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { StatusBadge, VerificationBadge } from "@/components/status";
import { ChecksList, GatewayPillars, ScoreGauge } from "@/components/checks";
import { DoorRadar, MapView, decisionColor, reverseGeocode } from "@/components/maps";
import { cn } from "@/lib/utils";
import { haversineM, offsetM } from "@/lib/geo";
import { GEOFENCE_M, matchGeofence, type RiskResult } from "@/lib/risk";
import { GeofenceTargets } from "@/components/geofence-targets";
import { AskCustomer, customerNote, useCustomerLocation } from "@/components/customer-location-control";

export interface SimShipment { id: string; awb: string; description: string; status: string; verificationState: string; customer: string; phone: string; address: string; lat: number; lng: number; rider: string; riderId: string; hub: string }
interface Result { attemptId: string; investigationId: string | null; claimType: string; distanceM: number; statusBefore: string; statusAfter: string; verificationState: string; risk: RiskResult; event: { seq: number; hash: string; prevHash: string } }
interface CallResult { id: string; mode: string; outcome: string; status: string; sentAt: string; replySeconds?: number }
type Claim = "DELIVERED" | "UNDELIVERED";
const REASONS = ["Customer not available", "Address not found", "Customer refused", "Premises closed"];
const FIX_REFRESH_MS = 60_000;
async function sha256Hex(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function downscale(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const scale = Math.min(1, 480 / Math.max(img.width, img.height));
    const c = document.createElement("canvas"); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.72);
  } finally { URL.revokeObjectURL(url); }
}

function SignaturePad({ onChange }: { onChange: (data: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 320, y: ((e.clientY - r.top) / r.height) * 120 }; };
  return (
    <div className="space-y-1.5">
      <canvas ref={ref} width={320} height={120} aria-label="Customer signature pad" className="h-28 w-full touch-none rounded-md border border-slate-300 bg-white"
        onPointerDown={(e) => { const g = ref.current!.getContext("2d")!; const p = pos(e); drawing.current = true; g.lineWidth = 2.2; g.lineCap = "round"; g.strokeStyle = "#032e56"; g.beginPath(); g.moveTo(p.x, p.y); e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (!drawing.current) return; const g = ref.current!.getContext("2d")!; const p = pos(e); g.lineTo(p.x, p.y); g.stroke(); }}
        onPointerUp={() => { drawing.current = false; onChange(ref.current!.toDataURL("image/png")); }} />
      <Button size="sm" variant="ghost" onClick={() => { ref.current!.getContext("2d")!.clearRect(0, 0, 320, 120); onChange(null); }}><Eraser />Clear signature</Button>
    </div>
  );
}

export function RiderSimulator({ shipments, initialId, staffLinks }: { shipments: SimShipment[]; initialId?: string; /** Case and shipment records are open to administrators, not riders. */ staffLinks: boolean }) {
  const router = useRouter();
  const [id, setId] = useState(initialId && shipments.some((s) => s.id === initialId) ? initialId : shipments[0]?.id ?? "");
  const s = useMemo(() => shipments.find((x) => x.id === id), [shipments, id]);
  const [claim, setClaim] = useState<Claim>("DELIVERED");
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [otp, setOtp] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const [reason, setReason] = useState(REASONS[0]);
  const [call, setCall] = useState<CallResult | null>(null);
  const [simOtp, setSimOtp] = useState<string | null>(null);
  const [otpMsg, setOtpMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const reset = () => { setLoc(null); setNear(null); setLocSource("simulated"); setAccuracy(null); setFixAt(null); setOtp(""); setPhoto(null); setSignature(null); setCall(null); setSimOtp(null); setOtpMsg(null); setResult(null); setErr(null); };
  const [near, setNear] = useState<string | null>(null);
  const [locSource, setLocSource] = useState<"device" | "simulated">("simulated");
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [fixAt, setFixAt] = useState<number | null>(null);
  type Fix = { lat: number; lng: number; source: "device" | "simulated"; accuracyM: number | null; fixAt: number };
  const setPin = (f: Fix) => {
    setLoc({ lat: f.lat, lng: f.lng }); setLocSource(f.source); setAccuracy(f.accuracyM); setFixAt(f.fixAt); setNear(null);
    reverseGeocode(f.lat, f.lng).then(setNear).catch(() => setNear(null));
  };
  const placeNear = (p: { lat: number; lng: number }) => setPin({ ...offsetM(p.lat, p.lng, 12), source: "simulated", accuracyM: null, fixAt: Date.now() });
  // Reads a fresh device fix (position, accuracy radius and the time it was taken).
  function readGps(): Promise<Fix | null> {
    if (!("geolocation" in navigator)) { setErr("This browser cannot share its location."); return Promise.resolve(null); }
    return new Promise((done) => navigator.geolocation.getCurrentPosition(
      (pos) => { const f: Fix = { lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6), source: "device", accuracyM: Math.round(pos.coords.accuracy), fixAt: pos.timestamp || Date.now() }; setPin(f); done(f); },
      (e) => { setErr(e.code === e.PERMISSION_DENIED ? "Location permission was denied. Allow it in the browser to use device GPS." : "Could not read the device location."); done(null); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    ));
  }
  async function useDeviceGps() { setBusy("gps"); setErr(null); await readGps(); setBusy(null); }
  // Device fixes older than a minute are refreshed before they are sent, so the server sees a current position.
  async function currentFix(): Promise<Fix | null> {
    if (!loc) return null;
    if (locSource === "device" && (!fixAt || Date.now() - fixAt > FIX_REFRESH_MS)) return readGps();
    return { ...loc, source: locSource, accuracyM: accuracy, fixAt: locSource === "device" ? fixAt! : Date.now() };
  }
  const { location: shared, refresh: refreshShared } = useCustomerLocation(id);
  // Same rule as the server: recent, precise, and a simulated customer only counts for a simulated rider.
  const customer = shared && !shared.problem && (shared.source !== "simulated" || !loc || locSource === "simulated") ? shared : null;
  const addressM = s && loc ? haversineM(loc.lat, loc.lng, s.lat, s.lng) : null;
  const customerM = customer && loc ? haversineM(loc.lat, loc.lng, customer.lat, customer.lng) : null;
  const fence = addressM === null ? null : matchGeofence(addressM, customerM);
  const inRange = !!fence?.by;

  async function post<T>(url: string, body?: unknown): Promise<T | null> {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await res.json();
    if (!res.ok) { setErr(j.error ?? "Request failed"); return null; }
    return j as T;
  }
  async function issueOtp() {
    if (!s) return null;
    setBusy("otp"); setErr(null);
    const f = await currentFix();
    if (!f) { setBusy(null); setErr("Set your location first. The OTP is sent only when you are in range."); return null; }
    const j = await post<{ mode: string; status: string; problem: string | null; simulatedOtp?: string }>(`/api/otp/${s.id}`, { lat: f.lat, lng: f.lng, locationSource: f.source, accuracyM: f.accuracyM, fixAt: f.source === "device" ? f.fixAt : null });
    setBusy(null);
    if (!j) return null;
    setSimOtp(j.simulatedOtp ?? null);
    if (j.mode !== "live") { setOtpMsg("Twilio is not connected, so the OTP message is simulated."); return j.simulatedOtp ?? null; }
    if (j.problem) { setOtpMsg(`WhatsApp did not accept the OTP: ${j.problem} (${j.status})`); return null; }
    setOtpMsg("OTP handed to WhatsApp. Waiting for delivery…");
    void watchOtp(s.id);
    return null;
  }
  // Follows Twilio's delivery report so a failed WhatsApp send is shown instead of a silent "sent".
  async function watchOtp(shipmentId: string) {
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 2500));
      const res = await fetch(`/api/otp/${shipmentId}`).catch(() => null);
      if (!res?.ok) continue;
      const m = (await res.json()) as { status: string; problem: string | null };
      if (m.problem) { setOtpMsg(`WhatsApp could not deliver the OTP: ${m.problem} (${m.status})`); return; }
      if (/^(delivered|read)/.test(m.status)) { setOtpMsg(`OTP ${m.status} on the customer's WhatsApp. Ask them for the code.`); return; }
    }
    setOtpMsg("OTP sent to WhatsApp. No delivery report yet; if it does not arrive, message the sandbox number from the phone and send again.");
  }
  async function placeCall() {
    if (!s) return;
    setBusy("call"); setErr(null);
    const j = await post<CallResult>("/api/calls", { shipmentId: s.id });
    setBusy(null);
    if (j) setCall(j);
  }

  async function submit() {
    if (!s) return;
    if (!loc) { setErr("Set your location first with Use my GPS."); return; }
    if (claim === "DELIVERED" && otp && !/^\d{6}$/.test(otp)) { setErr("OTP must be 6 digits, or left empty."); return; }
    setBusy("submit"); setErr(null);
    try {
      const f = await currentFix();
      if (!f) return;
      const sig = claim === "DELIVERED" ? signature : null;
      const j = await post<Result>("/api/attempts", {
        shipmentId: s.id, claimType: claim, lat: f.lat, lng: f.lng, locationSource: f.source, accuracyM: f.accuracyM, fixAt: f.source === "device" ? f.fixAt : null,
        otp: claim === "DELIVERED" ? otp || null : null,
        undeliveredReason: claim === "UNDELIVERED" ? reason : null,
        photoData: photo, photoHash: photo ? await sha256Hex(photo) : null,
        signatureData: sig, signatureHash: sig ? await sha256Hex(sig) : null,
      });
      if (j) { setResult(j); router.refresh(); }
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  }

  if (shipments.length === 0) return <Card><CardContent className="p-8 text-center text-sm text-slate-500">Every shipment has a final status. Reset the dataset in Settings to start again.</CardContent></Card>;

  const decision = result?.risk.decision;
  const Icon = decision === "GREEN" ? ShieldCheck : decision === "AMBER" ? ShieldQuestion : ShieldAlert;
  const toneBg = decision === "GREEN" ? "bg-emerald-50" : decision === "AMBER" ? "bg-amber-50" : "bg-red-50";

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        <Card>
          <CardContent className="space-y-3 pt-5">
            <select aria-label="Assigned shipment" value={id} onChange={(e) => { setId(e.target.value); reset(); }} className="h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm">
              {shipments.map((x) => <option key={x.id} value={x.id}>{x.id} · {x.customer} · {x.rider}{x.verificationState !== "NONE" ? ` · ${x.verificationState.replaceAll("_", " ").toLowerCase()}` : ""}</option>)}
            </select>
            {s ? <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-sm">
              <div><div className="font-medium">{s.customer} <span className="font-normal text-slate-500">· {s.description}</span></div><div className="text-xs text-slate-500">{s.address}</div></div>
              <div className="flex items-center gap-1.5"><StatusBadge s={s.status} /><VerificationBadge s={s.verificationState} /></div>
            </div> : null}
          </CardContent>
        </Card>

        <Card><CardHeader className="pb-2"><CardTitle className="flex flex-wrap items-center gap-2"><MapPin className="size-4" />Where are you? {loc ? (locSource === "device" ? <Badge tone="blue">Device GPS{accuracy ? ` ±${accuracy} m` : ""}</Badge> : <Badge tone="amber">Simulated location</Badge>) : null}</CardTitle><CardDescription>Be within {GEOFENCE_M} m of the delivery address, or of the customer wherever they are.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {s ? <GeofenceTargets addressM={addressM} customerM={customerM} customerNote={customerNote(shared, loc ? locSource : null)} customerEmpty={customer ? "Not located" : shared ? "Not usable" : "Not shared"}>
              <AskCustomer key={id} shipmentId={id} shared={shared} disabled={s.status !== "OUT_FOR_DELIVERY"} onChange={() => void refreshShared()} />
            </GeofenceTargets> : null}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy === "gps"} onClick={useDeviceGps}>{busy === "gps" ? <Loader2 className="animate-spin" /> : <LocateFixed />}Use my GPS</Button>
              <Button size="sm" variant="outline" onClick={() => { if (s) placeNear(s); }}><Home />At the address (simulated)</Button>
              {shared?.source === "simulated" && !shared.problem ? <Button size="sm" variant="outline" onClick={() => placeNear(shared)}><UserRound />With the customer (simulated)</Button> : null}
            </div>
            {fence ? (
              <p role="status" className={cn("rounded-md px-3 py-2 text-sm", inRange ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700")}>
                {fence.by === "address" ? "You are at the address. You can send the OTP." : fence.by === "customer" ? "You are with the customer. You can send the OTP." : `Out of range. Get within ${GEOFENCE_M} m of the address or the customer to send the OTP.`}
                {locSource === "device" && accuracy !== null && accuracy > 100 ? ` GPS accuracy is only ±${accuracy} m.` : ""}
              </p>
            ) : <p className="text-xs text-slate-500">Location, accuracy and the time of the fix are checked by the server before anything is saved.</p>}
            {s ? <MapView label="Delivery address, customer and rider location" center={{ lat: s.lat, lng: s.lng }} height={240}
              points={[{ lat: s.lat, lng: s.lng, color: "#065dac", title: "Delivery address", size: 8 }, ...(customer ? [{ lat: customer.lat, lng: customer.lng, color: "#7c3aed", title: customer.source === "simulated" ? "Customer (simulated location)" : "Customer's shared location", size: 12 }] : []), ...(loc ? [{ ...loc, color: decisionColor(decision ?? "AMBER"), title: locSource === "device" ? "Rider (device GPS)" : "Rider (simulated location)" }] : [])]}
              circles={[{ lat: s.lat, lng: s.lng, radiusM: GEOFENCE_M, color: "#33a44c" }, ...(customer ? [{ lat: customer.lat, lng: customer.lng, radiusM: GEOFENCE_M, color: "#7c3aed" }] : [])]}
              lines={loc ? [{ from: loc, to: fence?.nearest === "customer" && customer ? { lat: customer.lat, lng: customer.lng } : { lat: s.lat, lng: s.lng }, color: decisionColor(decision ?? "AMBER") }] : []} /> : null}
            {loc ? <p className="text-xs text-slate-600">Rider pin {loc.lat.toFixed(5)}, {loc.lng.toFixed(5)}{near ? <> · near <span className="text-slate-800">{near}</span></> : null}</p> : null}
          </CardContent></Card>

        <Card><CardHeader className="pb-2"><CardTitle>Status to save</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Status claim">
              {(["DELIVERED", "UNDELIVERED"] as Claim[]).map((c) => (
                <button key={c} role="radio" aria-checked={claim === c} onClick={() => { setClaim(c); setResult(null); }} className={cn("flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium", claim === c ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50")}>
                  {c === "DELIVERED" ? <PackageCheck className="size-4" /> : <PackageX className="size-4" />}{c === "DELIVERED" ? "Delivered" : "Undelivered"}
                </button>
              ))}
            </div>

            {claim === "DELIVERED" ? (
              <div className="space-y-2">
                <Label htmlFor="otp" className="flex items-center gap-1.5"><KeyRound className="size-3.5" />Customer OTP</Label>
                <div className="flex gap-2"><Input id="otp" inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} placeholder="6-digit code (empty if none)" />
                  <Button variant="outline" disabled={busy === "otp" || !inRange} onClick={issueOtp}>{busy === "otp" ? <Loader2 className="animate-spin" /> : !inRange ? <Lock /> : <Send />}Send OTP</Button></div>
                <p className="text-xs text-slate-500">Sent to the customer&apos;s WhatsApp only when you are at the address or with the customer. Valid for 10 minutes.</p>
                {otpMsg ? <p className="text-xs text-slate-600">{otpMsg}{simOtp ? <> Code: <button className="font-mono font-semibold text-blue-700 underline" onClick={() => setOtp(simOtp)}>{simOtp}</button></> : null}</p> : null}
              </div>
            ) : (
              <div className="space-y-3">
                <div><Label htmlFor="reason">Reason</Label>
                  <select id="reason" value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm">{REASONS.map((r) => <option key={r}>{r}</option>)}</select></div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm"><div className="font-medium">Tell the customer you are at the door</div><div className="text-xs text-slate-500">Sends a WhatsApp from Blue Dart. Wait about a minute for a reply before marking Undelivered.</div></div>
                    <Button size="sm" disabled={busy === "call"} onClick={() => placeCall()}>{busy === "call" ? <Loader2 className="animate-spin" /> : <MessageCircle />}{call ? "Send again" : "Send doorstep WhatsApp"}</Button>
                  </div>
                  {call ? <DoorstepStatus call={call} onUpdate={setCall} /> : null}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <span className="mb-1.5 block text-sm font-medium">{claim === "DELIVERED" ? "Photo of the handover" : "Doorstep photo"}</span>
                {photo ? (
                  <div className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo} alt="Proof preview" className="h-40 w-full rounded-md border object-cover" />
                    <Button size="sm" variant="outline" className="absolute right-2 top-2 bg-white/90" onClick={() => setPhoto(null)}>Remove</Button>
                  </div>
                ) : (
                  <label className="flex h-28 w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-md border border-dashed border-slate-300 bg-white text-sm text-slate-600 transition-colors hover:border-blue-400 hover:bg-blue-50/40">
                    <Camera className="size-5 text-slate-400" />Take or upload a photo
                    <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setPhoto(await downscale(f)); }} />
                  </label>
                )}
              </div>
              {claim === "DELIVERED" ? <div><span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium"><PenLine className="size-3.5" />Customer signature</span><SignaturePad key={id} onChange={setSignature} /></div> : null}
            </div>

            <Button size="lg" className="w-full" disabled={!!busy} onClick={submit}>{busy === "submit" ? <Loader2 className="animate-spin" /> : <Send />}Mark as {claim === "DELIVERED" ? "Delivered" : "Undelivered"}</Button>
            {err ? <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-700">{err}</p> : null}
          </CardContent></Card>
      </div>

      <div>
        <Card className="sticky top-4"><CardHeader><CardTitle>DoorProof verdict</CardTitle><CardDescription>Checked at the door, before the status is saved</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            {s ? <DoorRadar address={{ lat: s.lat, lng: s.lng }} customer={customer} rider={loc} decision={decision} /> : null}
            {!result ? (
              <p className="rounded-lg border border-dashed p-4 text-center text-sm text-slate-500">Set your location, capture the evidence, then press <strong>Mark as</strong>. Every gateway check and the decision appear here.</p>
            ) : (
              <div className="dp-rise space-y-4">
                <div className={`flex items-center gap-4 rounded-xl p-4 ${toneBg}`}>
                  <ScoreGauge score={result.risk.score} decision={result.risk.decision} />
                  <div>
                    <div className="flex items-center gap-2"><Icon className="size-6" style={{ color: decisionColor(decision) }} /><span className="font-display text-2xl font-semibold">{decision}</span></div>
                    <p className="mt-1 text-sm text-slate-700">{result.risk.nextAction}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-lg border p-2.5"><div className="text-xs text-slate-500">Tracking status before</div><StatusBadge s={result.statusBefore} /></div>
                  <div className="rounded-lg border p-2.5"><div className="text-xs text-slate-500">Tracking status after</div><StatusBadge s={result.statusAfter} />{result.statusAfter === result.statusBefore ? <span className="ml-1 text-xs font-medium text-slate-600">unchanged</span> : null}</div>
                </div>
                <GatewayPillars checks={result.risk.checks} />
                <ChecksList checks={result.risk.checks} />
                <div className="rounded-lg bg-blue-950 p-3 font-mono text-[11px] text-blue-100">
                  <div className="mb-1 font-sans text-xs font-medium text-white">TrustTrace record #{result.event.seq}</div>
                  <div className="break-all opacity-70">prev {result.event.prevHash}</div>
                  <div className="break-all text-emerald-300">hash {result.event.hash}</div>
                </div>
                {staffLinks ? <div className="flex flex-wrap gap-2">
                  {result.investigationId ? <Link href={`/investigations/${result.investigationId}`} className={buttonVariants({ variant: "red" })}>Open exception <ArrowRight /></Link> : null}
                  {decision === "AMBER" ? <Link href="/investigations#awaiting" className={buttonVariants({ variant: "amber" })}>Awaiting customer reply <ArrowRight /></Link> : null}
                  <Link href={`/shipments/${s?.id ?? ""}`} className={buttonVariants({ variant: "outline" })}>Shipment record</Link>
                </div> : null}
              </div>
            )}
          </CardContent></Card>
      </div>
    </div>
  );
}

/** Live state of the doorstep WhatsApp: time waited, and the customer's reply as soon as it arrives. */
function DoorstepStatus({ call, onUpdate }: { call: CallResult; onUpdate: (c: CallResult) => void }) {
  const [now, setNow] = useState(() => Date.now());
  const waiting = call.outcome === "sent";
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    const p = setInterval(async () => {
      const res = await fetch(`/api/calls?id=${call.id}`).catch(() => null);
      if (!res?.ok) return;
      const j = (await res.json()) as { outcome: string; replySeconds: number };
      if (j.outcome !== call.outcome) onUpdate({ ...call, outcome: j.outcome, replySeconds: j.replySeconds });
    }, 3000);
    return () => { clearInterval(t); clearInterval(p); };
  }, [waiting, call, onUpdate]);
  const waited = Math.max(0, Math.round((now - new Date(call.sentAt).getTime()) / 1000));
  const live = <Badge tone={call.mode === "live" ? "blue" : "slate"}>{call.mode === "live" ? "WhatsApp" : "simulated"}</Badge>;
  if (call.outcome === "failed") return <p className="mt-2 text-xs text-red-700">WhatsApp could not deliver the message ({call.status}). {live}</p>;
  if (call.outcome === "replied") return <p className="mt-2 text-xs text-amber-800"><strong>Customer replied</strong> after {call.replySeconds}s and is available. Hand over the parcel instead of marking Undelivered. {live}</p>;
  return <p className="mt-2 text-xs text-slate-700">Sent {waited}s ago, no reply yet. {waited < 60 ? `Wait ${60 - waited}s more before marking Undelivered.` : "You can mark Undelivered now."} {live}</p>;
}
