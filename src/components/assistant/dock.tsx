"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { MessageSquareText, Mic, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ChatPanel } from "./chat-panel";
import { VoicePanel } from "./voice-panel";

function prompts(path: string, role: string): string[] {
  if (role === "rider") return ["Which deliveries are still open?", "The customer is not at home, can I meet them?", "Is anything blocking shipment 1045?"];
  if (/^\/(shipments|investigations)\/./.test(path)) return ["Summarise this case and the strongest evidence", "Has this rider done this before?", "Send the rider back for fresh proof"];
  if (path.startsWith("/insights")) return ["Which rider needs attention first, and why?", "Compare RED rates by hub", "Which customers dispute most often?"];
  if (path.startsWith("/trusttrace")) return ["Has any ledger record been altered?", "Who made the last five supervisor decisions?", "How many ledger events were recorded each day?"];
  return ["What needs my attention right now?", "Which rider has the most RED decisions?", "Total value of shipments on hold, by hub"];
}

const TABS = [["chat", "Chat", MessageSquareText], ["voice", "Voice", Mic]] as const;

/** The DoorProof assistant, available on every page. Chat and voice share the same tools and rules. */
export function AssistantDock({ role, chatReady, voiceReady }: { role: string; chatReady: boolean; voiceReady: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"chat" | "voice">("chat");
  const panel = useRef<HTMLDivElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  useEffect(() => {
    if (!open) return;
    const button = launcher.current;
    panel.current?.focus();
    // On the window, because focus leaves the panel when a focused button is replaced.
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); button?.focus(); };
  }, [open]);
  const ideas = prompts(path, role);

  return (
    <>
      <button ref={launcher} type="button" onClick={() => setOpen(true)} className={cn("fixed bottom-[calc(var(--made-by-h)+1rem)] right-4 z-40 flex h-11 cursor-pointer items-center gap-2 rounded-full bg-blue-600 px-4 text-sm font-medium text-white shadow-lg transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 print:hidden", open && "invisible")}>
        <MessageSquareText className="size-4" />Ask DoorProof
      </button>
      {/* Kept mounted while closed, so a conversation or a live call survives closing the panel. */}
      <div ref={panel} tabIndex={-1} role="dialog" aria-label="DoorProof assistant"
        className={cn("fixed inset-x-0 bottom-[var(--made-by-h)] z-50 h-[85dvh] flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl outline-none sm:inset-x-auto sm:bottom-[calc(var(--made-by-h)+1rem)] sm:right-4 sm:h-[min(640px,calc(100dvh-var(--made-by-h)-2rem))] sm:w-[420px] sm:rounded-2xl", open ? "flex" : "hidden")}>
        <div className="flex items-center border-b border-slate-200 px-3 py-2.5">
          <div role="tablist" aria-label="Assistant mode" className="flex rounded-lg bg-slate-100 p-0.5">
            {TABS.map(([id, label, Icon]) => (
              <button key={id} id={`dp-tab-${id}`} role="tab" type="button" aria-selected={tab === id} aria-controls={`dp-panel-${id}`} onClick={() => setTab(id)} className={cn("flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-sm", tab === id ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600")}><Icon className="size-3.5" />{label}</button>
            ))}
          </div>
          <button type="button" aria-label="Close assistant" onClick={close} className="ml-auto grid size-9 cursor-pointer place-items-center rounded-md text-slate-500 hover:bg-slate-100"><X className="size-4" /></button>
        </div>
        <div id="dp-panel-chat" role="tabpanel" aria-labelledby="dp-tab-chat" className={cn("min-h-0 flex-1 flex-col", tab === "chat" ? "flex" : "hidden")}><ChatPanel suggestions={ideas} ready={chatReady} /></div>
        <div id="dp-panel-voice" role="tabpanel" aria-labelledby="dp-tab-voice" className={cn("min-h-0 flex-1 flex-col", tab === "voice" ? "flex" : "hidden")}><VoicePanel page={path} examples={ideas} ready={voiceReady} /></div>
      </div>
    </>
  );
}
