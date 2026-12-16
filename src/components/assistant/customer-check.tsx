"use client";
import { useState } from "react";
import { Loader2, Mic, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Transcript } from "./voice-panel";
import { useVoice } from "./use-voice";

export function CustomerCheck({ token, claim, voice }: { token: string; claim: string; voice: boolean }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const v = useVoice();
  const live = v.status !== "idle";
  const delivered = claim === "DELIVERED";
  const url = `/api/confirm/${token}`;

  const answer = async (a: "yes" | "no") => {
    setBusy(true); setErr(null);
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer: a }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (r?.ok) setDone(j.message as string); else setErr((j.error as string | undefined) ?? "That did not go through. Please try again.");
  };

  if (done) return <p role="status" className="mt-5 rounded-lg bg-emerald-50 p-4 text-emerald-900">Thank you. {done}</p>;
  // A customer cannot fix an empty Vapi wallet, so point them to the buttons instead.
  const voiceError = v.error && /credits/.test(v.error) ? "Voice is unavailable right now. Please use the buttons." : v.error;
  return (
    <div className="mt-5 space-y-4">
      {!live ? (
        <div className="grid grid-cols-2 gap-3">
          <Button size="lg" variant="green" disabled={busy} onClick={() => void answer("yes")}>{delivered ? "Yes, I have it" : "Yes, I was away"}</Button>
          <Button size="lg" variant="outline" disabled={busy} onClick={() => void answer("no")}>{delivered ? "No, I don't" : "No, I was there"}</Button>
        </div>
      ) : null}
      {voice && live ? <Button size="lg" variant="red" className="w-full" onClick={v.stop}>{v.status === "connecting" ? <Loader2 className="animate-spin" /> : <PhoneOff />}{v.status === "connecting" ? "Connecting" : "End call"}</Button> : null}
      {voice && !live ? <Button size="lg" className="w-full" disabled={busy} onClick={() => void v.start(url)}><Mic />Answer by voice, English or हिन्दी</Button> : null}
      {v.lines.length ? <div className="max-h-64 overflow-y-auto"><Transcript lines={v.lines} /></div> : null}
      {err || voiceError ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{err ?? voiceError}</p> : null}
    </div>
  );
}
