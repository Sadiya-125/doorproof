"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MapPin, Camera, KeyRound, Send, Loader2, Navigation, ImagePlus, ShieldCheck, ShieldAlert, ShieldQuestion, ArrowRight } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { DecisionBadge, StatusBadge, VerificationBadge } from "@/components/status";
import { ChecksList, ScoreGauge } from "@/components/checks";
import type { RiskResult } from "@/lib/risk";

export interface SimShipment { id: string; awb: string; description: string; status: string; verificationState: string; customer: string; phone: string; address: string; lat: number; lng: number; rider: string; riderId: string; hub: string }
interface Result { attemptId: string; investigationId: string | null; distanceM: number; statusBefore: string; statusAfter: string; verificationState: string; risk: RiskResult; event: { seq: number; hash: string; prevHash: string } }

function offset(lat: number, lng: number, m: number) {
  const d = m / Math.SQRT2;
  return { lat: +(lat + d / 111320).toFixed(6), lng: +(lng + d / (111320 * Math.cos((lat * Math.PI) / 180))).toFixed(6) };
}
async function sha256Hex(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("");
}
function samplePhoto(label: string): string {
  const c = document.createElement("canvas"); c.width = 320; c.height = 200;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 320, 200); grad.addColorStop(0, "#cbd5e1"); grad.addColorStop(1, "#94a3b8");
  g.fillStyle = grad; g.fillRect(0, 0, 320, 200);
  g.fillStyle = "#8b5a2b"; g.fillRect(110, 70, 100, 80); g.fillStyle = "#a0703f"; g.fillRect(110, 70, 100, 14);
  g.fillStyle = "#0f172a"; g.font = "bold 13px sans-serif"; g.fillText("SIMULATED DELIVERY PHOTO", 12, 22);
  g.font = "11px sans-serif"; g.fillText(label, 12, 188); g.fillText(new Date().toISOString(), 170, 188);
  return c.toDataURL("image/jpeg", 0.7);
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

export function RiderSimulator({ shipments, initialId, canSubmit }: { shipments: SimShipment[]; initialId?: string; canSubmit: boolean }) {
  const router = useRouter();
  const [id, setId] = useState(initialId && shipments.some((s) => s.id === initialId) ? initialId : shipments[0]?.id ?? "");
  const s = useMemo(() => shipments.find((x) => x.id === id), [shipments, id]);
  const [lat, setLat] = useState<string>(""); const [lng, setLng] = useState<string>("");
  const [otp, setOtp] = useState(""); const [photo, setPhoto] = useState<string | null>(null);
  const [simulatedOtp, setSimulatedOtp] = useState<string | null>(null);
  const [scenario, setScenario] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [otpMsg, setOtpMsg] = useState<string | null>(null);

  const reset = () => { setLat(""); setLng(""); setOtp(""); setPhoto(null); setResult(null); setErr(null); setScenario(null); setSimulatedOtp(null); setOtpMsg(null); };
  const place = (m: number) => { if (!s) return; const p = offset(s.lat, s.lng, m); setLat(String(p.lat)); setLng(String(p.lng)); };

  async function issueOtp(): Promise<string | null> {
    if (!s) return null;
    const res = await fetch(`/api/otp/${s.id}`, { method: "POST" });
    const j = await res.json();
    if (!res.ok) { setErr(j.error ?? "Could not issue OTP"); return null; }
    setSimulatedOtp(j.simulatedOtp ?? null);
    setOtpMsg(j.mode === "live" ? "OTP sent to customer by SMS via Twilio." : "Twilio is not configured, so the SMS was simulated. The issued code is shown below.");
    return j.simulatedOtp ?? null;
  }

  async function applyScenario(kind: "GREEN" | "AMBER" | "RED") {
    if (!s) return;
    setResult(null); setErr(null); setScenario(kind);
    if (kind === "GREEN") { place(12); setPhoto(samplePhoto(`${s.awb} at door`)); const code = await issueOtp(); setOtp(code ?? ""); }
    if (kind === "AMBER") { place(320); setOtp(""); setPhoto(samplePhoto(`${s.awb} near address`)); }
    if (kind === "RED") { place(1800); setOtp(""); setPhoto(samplePhoto(`${s.awb} unverified`)); }
  }

  async function submit() {
    if (!s) return;
    const la = Number(lat), ln = Number(lng);
    if (!lat || !lng || Number.isNaN(la) || Number.isNaN(ln)) { setErr("Set a simulated location first (use a preset or enter coordinates)."); return; }
    if (otp && !/^\d{6}$/.test(otp)) { setErr("OTP must be 6 digits, or left empty."); return; }
    setBusy(true); setErr(null);
    try {
      const res = await fetch("/api/attempts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ shipmentId: s.id, lat: la, lng: ln, otp: otp || null, photoData: photo, photoHash: photo ? await sha256Hex(photo) : null }) });
      const j = await res.json();
      if (!res.ok) { setErr(j.error ?? "Submission failed"); return; }
      setResult(j); router.refresh();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  if (shipments.length === 0) return <Card><CardContent className="p-8 text-center text-sm text-slate-500">All shipments are delivered. Reset the dataset in Settings to start again.</CardContent></Card>;

  const dist = s && lat && lng ? Math.round(haversine(Number(lat), Number(lng), s.lat, s.lng)) : null;
  const Icon = result?.risk.decision === "GREEN" ? ShieldCheck : result?.risk.decision === "AMBER" ? ShieldQuestion : ShieldAlert;

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="space-y-4">
        <Card><CardHeader><CardTitle>1. Assigned shipment</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <select aria-label="Select shipment" value={id} onChange={(e) => { setId(e.target.value); reset(); }} className="h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm">
              {shipments.map((x) => <option key={x.id} value={x.id}>{x.id} · {x.customer} · {x.rider}{x.verificationState !== "NONE" ? ` · ${x.verificationState.replaceAll("_", " ")}` : ""}</option>)}
            </select>
            {s ? <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-sm">
              <div><div className="text-xs text-slate-500">Customer</div><div className="font-medium">{s.customer}</div><div className="text-xs text-slate-500">{s.phone}</div></div>
              <div><div className="text-xs text-slate-500">Rider</div><div className="font-medium">{s.rider}</div><div className="text-xs text-slate-500">{s.hub}</div></div>
              <div className="col-span-2"><div className="text-xs text-slate-500">Deliver to</div><div>{s.address}</div><div className="text-xs text-slate-500">{s.lat.toFixed(5)}, {s.lng.toFixed(5)} · {s.description}</div></div>
              <div className="col-span-2 flex items-center gap-2"><span className="text-xs text-slate-500">Official status</span><StatusBadge s={s.status} /><VerificationBadge s={s.verificationState} /></div>
            </div> : null}
          </CardContent></Card>

        <Card><CardHeader><CardTitle>Scenarios</CardTitle><CardDescription>Prefill the evidence for each outcome, then submit.</CardDescription></CardHeader>
          <CardContent className="grid grid-cols-3 gap-2">
            <Button variant="outline" className={scenario === "GREEN" ? "ring-2 ring-emerald-500" : ""} onClick={() => applyScenario("GREEN")}><span className="size-2 rounded-full bg-emerald-500" />At door + OTP</Button>
            <Button variant="outline" className={scenario === "AMBER" ? "ring-2 ring-amber-500" : ""} onClick={() => applyScenario("AMBER")}><span className="size-2 rounded-full bg-amber-500" />Nearby, no OTP</Button>
            <Button variant="outline" className={scenario === "RED" ? "ring-2 ring-red-500" : ""} onClick={() => applyScenario("RED")}><span className="size-2 rounded-full bg-red-500" />1.8 km, no OTP</Button>
          </CardContent></Card>

        <Card><CardHeader><CardTitle className="flex items-center gap-2"><MapPin className="size-4" />2. Location <Badge tone="amber">Simulated</Badge></CardTitle><CardDescription>Simulated coordinates. DoorProof recomputes distance on the server.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => place(12)}><Navigation />At door (12 m)</Button>
              <Button size="sm" variant="outline" onClick={() => place(320)}>Nearby (320 m)</Button>
              <Button size="sm" variant="outline" onClick={() => place(1800)}>1.8 km away</Button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label htmlFor="lat">Latitude</Label><Input id="lat" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="19.11" /></div>
              <div><Label htmlFor="lng">Longitude</Label><Input id="lng" inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} placeholder="72.86" /></div>
            </div>
            {dist !== null && !Number.isNaN(dist) ? <p className="text-xs text-slate-500">Approx. {dist >= 1000 ? `${(dist / 1000).toFixed(2)} km` : `${dist} m`} from destination (simulated)</p> : null}
          </CardContent></Card>

        <Card><CardHeader><CardTitle className="flex items-center gap-2"><KeyRound className="size-4" />3. Customer OTP</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <div className="flex gap-2"><Input aria-label="Customer OTP" inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} placeholder="6-digit code from customer (leave empty if none)" />
              <Button variant="outline" onClick={issueOtp}>Send OTP</Button></div>
            {otpMsg ? <p className="text-xs text-slate-600">{otpMsg}</p> : null}
            {simulatedOtp ? <p className="text-xs"><Badge tone="amber">Simulated SMS</Badge> Customer&apos;s code: <button className="font-mono font-semibold underline" onClick={() => setOtp(simulatedOtp)}>{simulatedOtp}</button></p> : null}
          </CardContent></Card>

        <Card><CardHeader><CardTitle className="flex items-center gap-2"><Camera className="size-4" />4. Delivery photograph</CardTitle></CardHeader>
          <CardContent className="flex items-center gap-3">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt="Delivery evidence preview" className="h-24 w-36 rounded-md border object-cover" />
            ) : <div className="grid h-24 w-36 place-items-center rounded-md border border-dashed text-xs text-slate-400">No photo</div>}
            <div className="flex flex-col gap-2">
              <label className={buttonVariants({ variant: "outline", size: "sm" })}><ImagePlus />Upload photo<input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setPhoto(await downscale(f)); }} /></label>
              <Button size="sm" variant="ghost" onClick={() => s && setPhoto(samplePhoto(s.awb))}>Use simulated photo</Button>
              {photo ? <Button size="sm" variant="ghost" onClick={() => setPhoto(null)}>Remove</Button> : null}
            </div>
          </CardContent></Card>

        <Button size="lg" className="w-full" disabled={busy || !canSubmit} onClick={submit}>{busy ? <Loader2 className="animate-spin" /> : <Send />}Submit &quot;Delivered&quot; status</Button>
        {!canSubmit ? <p className="text-xs text-slate-500">Your role cannot submit attempts. Switch to Rider or Administrator in <Link href="/settings" className="underline">Settings</Link>.</p> : null}
        {err ? <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-700">{err}</p> : null}
      </div>

      <div>
        <Card className="sticky top-4"><CardHeader><CardTitle>DoorProof verdict</CardTitle><CardDescription>Scored before the status is saved</CardDescription></CardHeader>
          <CardContent>
            {!result ? (
              <div className="grid min-h-72 place-items-center rounded-lg border border-dashed text-center text-sm text-slate-500"><div><ShieldQuestion className="mx-auto mb-2 size-8 text-slate-300" />Choose a scenario or enter evidence, then submit.<br />The risk score, checks and decision appear here.</div></div>
            ) : (
              <div className="dp-rise space-y-4">
                <div className={`flex items-center gap-4 rounded-xl p-4 ${result.risk.decision === "GREEN" ? "bg-emerald-50" : result.risk.decision === "AMBER" ? "bg-amber-50" : "bg-red-50"}`}>
                  <ScoreGauge score={result.risk.score} decision={result.risk.decision} />
                  <div>
                    <div className="flex items-center gap-2"><Icon className={`size-6 ${result.risk.decision === "GREEN" ? "text-emerald-600" : result.risk.decision === "AMBER" ? "text-amber-600" : "text-red-600"}`} /><span className="font-display text-2xl font-semibold">{result.risk.decision}</span></div>
                    <p className="mt-1 text-sm text-slate-700">{result.risk.nextAction}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-lg border p-2.5"><div className="text-xs text-slate-500">Official status before</div><StatusBadge s={result.statusBefore} /></div>
                  <div className="rounded-lg border p-2.5"><div className="text-xs text-slate-500">Official status after</div><StatusBadge s={result.statusAfter} />{result.statusAfter === result.statusBefore ? <span className="ml-1 text-xs font-medium text-slate-600">unchanged</span> : null}</div>
                </div>
                <div><div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">Verification checks</div><ChecksList checks={result.risk.checks} /></div>
                <div><div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">Reasons</div><ul className="list-disc space-y-0.5 pl-5 text-sm text-slate-700">{result.risk.reasons.map((r) => <li key={r}>{r}</li>)}</ul></div>
                <div className="rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-slate-300">
                  <div className="mb-1 font-sans text-xs font-medium text-white">TrustTrace event #{result.event.seq}</div>
                  <div className="break-all">prev {result.event.prevHash}</div>
                  <div className="break-all text-emerald-300">hash {result.event.hash}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {result.investigationId ? <Link href={`/investigations/${result.investigationId}`} className={buttonVariants({ variant: "red" })}>Open investigation <ArrowRight /></Link> : null}
                  {result.risk.decision === "AMBER" ? <Link href="/verification" className={buttonVariants({ variant: "amber" })}>Customer confirmation <ArrowRight /></Link> : null}
                  <Link href={`/trusttrace?shipment=${s?.id ?? ""}`} className={buttonVariants({ variant: "outline" })}>View in TrustTrace</Link>
                </div>
                <DecisionBadge d={result.risk.decision} />
              </div>
            )}
          </CardContent></Card>
      </div>
    </div>
  );
}

function haversine(a: number, b: number, c: number, d: number) {
  const R = 6371000, r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
