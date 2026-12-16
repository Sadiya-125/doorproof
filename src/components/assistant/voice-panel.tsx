"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Mic, MicOff, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ActionCard, isAction } from "./action-card";
import { turnText, type Turn } from "@/lib/transcript";
import { useVoice, type VoiceToolCall } from "./use-voice";

export function Transcript({ turns }: { turns: Turn[] }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [turns]);
  return (
    <div className="space-y-2 text-sm" aria-live="polite">
      {turns.map((t, i) => <p key={i} className={cn("w-fit max-w-[88%] rounded-xl px-3 py-2", t.role === "user" ? "ml-auto rounded-br-sm bg-blue-600 text-white" : "rounded-bl-sm bg-slate-100 text-slate-800")}>{turnText(t)}</p>)}
      <div ref={end} />
    </div>
  );
}

export function VoicePanel({ page, examples, ready }: { page: string; examples: string[]; ready: boolean }) {
  const router = useRouter();
  const [action, setAction] = useState<VoiceToolCall | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const v = useVoice((c) => { if (isAction(c.name)) { setNote(null); setAction(c); } });
  const live = v.status !== "idle";

  const confirm = async () => {
    if (!action) return;
    setBusy(true);
    const r = await fetch("/api/assistant/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tool: action.name, input: action.input }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false); setAction(null);
    if (r?.ok) {
      setNote({ ok: true, text: "Done and recorded." });
      v.tell(`The user confirmed ${action.name} on screen and it succeeded: ${JSON.stringify(j.result).slice(0, 600)}. Tell them in one sentence.`);
      router.refresh();
    } else {
      const text = (j.error as string | undefined) ?? "It could not be completed.";
      setNote({ ok: false, text });
      v.tell(`The user confirmed ${action.name} but it failed: ${text}. Tell them in one sentence.`);
    }
  };
  const decline = () => { setAction(null); v.tell("The user cancelled the action on screen. Nothing was changed. Acknowledge briefly."); };
  const begin = () => { setAction(null); setNote(null); void v.start("/api/assistant/voice/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page }) }); };

  return (
    <>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {v.turns.length ? <Transcript turns={v.turns} /> : !live ? (
          <div className="space-y-2 text-sm text-slate-600">
            <p>{ready ? "Talk to DoorProof hands-free in English, Hindi or Hinglish, and it answers the same way. Changes appear here for you to confirm." : "Voice is not connected yet. An administrator needs to add the Vapi public key (NEXT_PUBLIC_VAPI_WEB_TOKEN) and redeploy."}</p>
            {ready ? <ul className="space-y-1 text-slate-500">{examples.map((e) => <li key={e}>“{e}”</li>)}</ul> : null}
          </div>
        ) : null}
        {action ? <ActionCard name={action.name} input={action.input} busy={busy} onConfirm={() => void confirm()} onDecline={decline} /> : null}
        {note ? <p role="status" className={cn("rounded-md px-3 py-2 text-sm", note.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700")}>{note.text}</p> : null}
        {v.error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{v.error}</p> : null}
      </div>
      <div className="flex items-center gap-2 border-t border-slate-200 p-3">
        {live ? <>
          <span className="flex flex-1 items-center gap-2 text-sm text-slate-600">
            {v.status === "connecting" ? <Loader2 className="size-4 animate-spin" /> : <span className={cn("size-2 rounded-full", v.speaking ? "bg-blue-600" : v.muted ? "bg-slate-300" : "animate-pulse bg-emerald-500")} />}
            {v.status === "connecting" ? "Connecting" : v.speaking ? "Speaking" : v.muted ? "Muted" : "Listening"}
          </span>
          <Button variant="outline" className="w-9 px-0" aria-label={v.muted ? "Unmute" : "Mute"} disabled={v.status !== "live"} onClick={v.toggleMute}>{v.muted ? <MicOff /> : <Mic />}</Button>
          <Button variant="red" onClick={v.stop}><PhoneOff />End</Button>
        </> : <Button className="w-full" disabled={!ready} onClick={begin}><Mic />Start talking</Button>}
      </div>
    </>
  );
}
