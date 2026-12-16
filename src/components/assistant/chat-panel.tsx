"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isToolUIPart, lastAssistantMessageIsCompleteWithApprovalResponses } from "ai";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowUp, Loader2, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActionCard, isAction } from "./action-card";
import { ToolResult, type ToolState } from "./tool-result";

// The page is read when a message is sent, so the assistant knows what the user is looking at.
const transport = new DefaultChatTransport({
  api: "/api/assistant/chat",
  prepareSendMessagesRequest: ({ messages }) => ({ body: { messages, page: window.location.pathname } }),
});

function readError(e: Error | undefined): string | null {
  if (!e) return null;
  try { return (JSON.parse(e.message) as { error?: string }).error ?? e.message; } catch { return e.message; }
}

export function ChatPanel({ suggestions, ready }: { suggestions: string[]; ready: boolean }) {
  const router = useRouter();
  const [input, setInput] = useState("");
  const { messages, sendMessage, status, stop, error, regenerate, addToolApprovalResponse } = useChat({ transport, sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses });
  const busy = status === "submitted" || status === "streaming";
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages, status]);

  // After an action runs, reload the page data behind the panel.
  const done = messages.flatMap((m) => m.parts).filter((p) => isToolUIPart(p) && p.state === "output-available" && isAction(getToolName(p))).length;
  const seen = useRef(0);
  useEffect(() => { if (done > seen.current) router.refresh(); seen.current = done; }, [done, router]);

  const waiting = messages.at(-1)?.parts.some((p) => isToolUIPart(p) && p.state === "approval-requested") ?? false;
  const send = (text: string) => { const t = text.trim(); if (!t || busy || waiting) return; setInput(""); void sendMessage({ text: t }); };
  const problem = readError(error);

  return (
    <>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.length === 0 ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">{ready ? "Ask about shipments, riders, cases or the database. Anything that changes data waits for your confirmation." : "Chat is not connected yet. An administrator needs to add GEMINI_API_KEY in Vercel and redeploy."}</p>
            {ready ? <div className="flex flex-col items-start gap-2">{suggestions.map((s) => <button key={s} type="button" onClick={() => send(s)} className="cursor-pointer rounded-lg border border-slate-200 px-3 py-2 text-left text-sm text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50">{s}</button>)}</div> : null}
          </div>
        ) : null}
        {messages.map((m) => m.role === "user" ? (
          <div key={m.id} className="ml-auto w-fit max-w-[88%] whitespace-pre-wrap break-words rounded-xl rounded-br-sm bg-blue-600 px-3 py-2 text-sm text-white">{m.parts.map((p) => (p.type === "text" ? p.text : "")).join("")}</div>
        ) : (
          <div key={m.id} className="space-y-3">
            {m.parts.map((p, i) => {
              if (p.type === "text") return p.text.trim() ? (
                <div key={i} className="dp-md text-sm text-slate-800"><Markdown remarkPlugins={[remarkGfm]} components={{
                  // Replies can quote text from records, so only in-app links work and images are never loaded.
                  a: ({ href, children }) => href?.startsWith("/") && !href.startsWith("//") ? <Link href={href}>{children}</Link> : <span>{children}</span>,
                  img: () => null,
                }}>{p.text}</Markdown></div>
              ) : null;
              if (!isToolUIPart(p)) return null;
              const name = getToolName(p), toolInput = (p.input ?? {}) as Record<string, unknown>;
              if (p.state === "approval-requested") return <ActionCard key={p.toolCallId} name={name} input={toolInput} onConfirm={() => void addToolApprovalResponse({ id: p.approval.id, approved: true })} onDecline={() => void addToolApprovalResponse({ id: p.approval.id, approved: false })} />;
              const state: ToolState = p.state === "output-available" ? "done" : p.state === "output-error" ? "error" : p.state === "output-denied" || (p.state === "approval-responded" && !p.approval.approved) ? "declined" : "running";
              return <ToolResult key={p.toolCallId} name={name} state={state} input={toolInput} output={p.state === "output-available" ? p.output : undefined} error={p.state === "output-error" ? p.errorText : undefined} />;
            })}
          </div>
        ))}
        {status === "submitted" ? <Loader2 className="size-4 animate-spin text-slate-400" aria-label="Working" /> : null}
        {problem ? <div role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{problem} <button type="button" className="cursor-pointer font-medium underline" onClick={() => void regenerate()}>Try again</button></div> : null}
        <div ref={end} />
      </div>
      <form className="flex items-end gap-2 border-t border-slate-200 p-3" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <textarea aria-label="Message" rows={1} value={input} disabled={!ready} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(input); } }}
          placeholder={waiting ? "Confirm or cancel the action above first" : "Ask a question"} className="field-sizing-content max-h-32 min-h-9 flex-1 resize-none rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-blue-500" />
        {busy ? <Button type="button" variant="outline" className="w-9 px-0" aria-label="Stop" onClick={() => void stop()}><Square /></Button> : <Button type="submit" className="w-9 px-0" aria-label="Send" disabled={!ready || waiting || !input.trim()}><ArrowUp /></Button>}
      </form>
    </>
  );
}
