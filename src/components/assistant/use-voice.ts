"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type Vapi from "@vapi-ai/web";

export type VoiceStatus = "idle" | "connecting" | "live";
export interface Line { role: "user" | "assistant"; text: string; final: boolean }
export interface VoiceToolCall { id: string; name: string; input: Record<string, unknown> }

/** Plain explanation of the failures people actually hit. */
function explain(e: unknown): string {
  const text = (() => { try { return e instanceof Error ? `${e.name} ${e.message}` : JSON.stringify(e); } catch { return String(e); } })() ?? "";
  if (/wallet|credits|upgrade your plan/i.test(text)) return "The Vapi account is out of credits, so voice calls are paused. Top it up at dashboard.vapi.ai.";
  if (/notallowed|permission/i.test(text)) return "The microphone is blocked. Allow it in the browser's address bar and try again.";
  if (/notfound|no.*microphone/i.test(text)) return "No microphone was found on this device.";
  return "The voice call could not continue. Please try again.";
}

export function useVoice(onToolCall?: (c: VoiceToolCall) => void) {
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [lines, setLines] = useState<Line[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const vapi = useRef<Vapi | null>(null);
  const toolHandler = useRef(onToolCall);
  useEffect(() => { toolHandler.current = onToolCall; }, [onToolCall]);
  useEffect(() => () => { void vapi.current?.stop(); }, []);

  const start = useCallback(async (sessionUrl: string, init?: RequestInit) => {
    setError(null); setLines([]); setMuted(false); setStatus("connecting");
    try {
      const res = await fetch(sessionUrl, init);
      const j = await res.json();
      if (!res.ok) { setError(j.error ?? "Voice is not available"); setStatus("idle"); return; }
      const { default: VapiClient } = await import("@vapi-ai/web");
      const v = new VapiClient(process.env.NEXT_PUBLIC_VAPI_WEB_TOKEN!);
      vapi.current = v;
      const fail = (e: unknown) => { console.error("voice", e); setError(explain(e)); };
      v.on("call-start", () => setStatus("live"));
      v.on("call-end", () => { setStatus("idle"); setSpeaking(false); });
      v.on("speech-start", () => setSpeaking(true));
      v.on("speech-end", () => setSpeaking(false));
      v.on("error", fail);
      v.on("call-start-failed", (e) => { fail(e); setStatus("idle"); });
      v.on("message", (m) => {
        if (m.type === "transcript" && (m.role === "user" || m.role === "assistant")) {
          const next: Line = { role: m.role, text: String(m.transcript ?? ""), final: m.transcriptType === "final" };
          // Partial transcripts replace each other until the final one arrives.
          setLines((prev) => {
            const last = prev[prev.length - 1];
            return last && last.role === next.role && !last.final ? [...prev.slice(0, -1), next] : [...prev, next];
          });
        }
        if (m.type === "tool-calls") for (const c of m.toolCallList ?? []) {
          const raw = c.function?.arguments ?? c.arguments ?? {};
          let input = raw;
          if (typeof raw === "string") { try { input = JSON.parse(raw || "{}"); } catch { continue; } }
          toolHandler.current?.({ id: c.id, name: c.function?.name ?? c.name, input });
        }
      });
      const call = await v.start(j.assistant);
      if (!call) setStatus("idle");
    } catch (e) { setError(explain(e)); setStatus("idle"); }
  }, []);

  const stop = useCallback(() => { void vapi.current?.stop(); setStatus("idle"); }, []);
  const toggleMute = useCallback(() => { const next = !muted; vapi.current?.setMuted(next); setMuted(next); }, [muted]);
  /** Tells the assistant what happened on screen, so it can say so. */
  const tell = useCallback((content: string) => { if (status === "live") vapi.current?.send({ type: "add-message", message: { role: "system", content }, triggerResponseEnabled: true }); }, [status]);
  return { status, lines, speaking, muted, error, start, stop, toggleMute, tell };
}
