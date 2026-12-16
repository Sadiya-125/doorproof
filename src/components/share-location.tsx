"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, LocateFixed, MapPinOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CUSTOMER_LOCATION_MAX_ACCURACY_M } from "@/lib/risk";

const SEND_EVERY_MS = 15_000;

/** Sends the customer's position while this page is open, and removes it when they stop. */
export function ShareLocation({ token }: { token: string }) {
  const url = `/api/share/${token}`;
  const [state, setState] = useState<"idle" | "starting" | "live" | "ended">("idle");
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const watch = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const last = useRef<GeolocationPosition | null>(null);
  const sending = useRef<Promise<unknown>>(Promise.resolve());

  const halt = () => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    if (timer.current) clearInterval(timer.current);
    watch.current = null; timer.current = null;
  };
  useEffect(() => halt, []);

  async function send(p: GeolocationPosition) {
    const req = fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy }) }).catch(() => null);
    sending.current = req;
    const r = await req;
    if (watch.current === null) return;
    if (r?.status === 410) { halt(); setState("ended"); return; }
    if (r?.ok) { setState("live"); setErr(null); } else setErr("Your location did not reach us. We will keep trying.");
  }
  function start() {
    if (!("geolocation" in navigator)) { setErr("This browser cannot share a location. Send it in the WhatsApp chat instead."); return; }
    setErr(null); setState("starting");
    watch.current = navigator.geolocation.watchPosition(
      (p) => { const first = !last.current; last.current = p; setAccuracy(Math.round(p.coords.accuracy)); if (first) void send(p); },
      (e) => { if (last.current) return; halt(); setState("idle"); setErr(e.code === e.PERMISSION_DENIED ? "Location is blocked. Allow it in your browser, or send your location in the WhatsApp chat." : "Your location could not be found. Try again near a window or outdoors."); },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
    // Resent on a timer even when standing still, so the rider sees that it is current.
    timer.current = setInterval(() => { if (last.current) void send(last.current); }, SEND_EVERY_MS);
  }
  async function stop() {
    halt(); last.current = null; setState("idle");
    // An update already on its way must not arrive after the removal.
    await sending.current;
    const r = await fetch(url, { method: "DELETE" }).catch(() => null);
    setErr(r?.ok || r?.status === 410 ? null : "We could not confirm that your location was removed. Press Share, then Stop again.");
  }

  if (state === "ended") return <p role="status" className="mt-5 rounded-lg bg-slate-50 p-4 text-slate-700">Sharing has ended. This link has expired or the delivery is finished.</p>;
  return (
    <div className="mt-5 space-y-3">
      {state === "live" ? (
        <div role="status" className="rounded-lg bg-emerald-50 p-4 text-emerald-900">
          <p className="font-medium">Your delivery partner can see where you are.</p>
          <p className="mt-1 text-sm">Keep this page open until they reach you.{accuracy !== null && accuracy > CUSTOMER_LOCATION_MAX_ACCURACY_M ? ` Your location is only accurate to about ${accuracy} m. Turn on precise location or step outside.` : ""}</p>
        </div>
      ) : null}
      {state === "live"
        ? <Button size="lg" variant="outline" className="w-full" onClick={() => void stop()}><MapPinOff />Stop sharing</Button>
        : <Button size="lg" variant="green" className="w-full" disabled={state === "starting"} onClick={start}>{state === "starting" ? <Loader2 className="animate-spin" /> : <LocateFixed />}{state === "starting" ? "Finding you" : "Share my location"}</Button>}
      {err ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p> : null}
    </div>
  );
}
