import { createAgentUIStreamResponse, isStepCount, ToolLoopAgent, tool, type ToolSet } from "ai";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { handleError } from "@/lib/api";
import { callerFrom } from "@/lib/assistant/caller";
import { chatEnabled, chatModel } from "@/lib/assistant/model";
import { systemPrompt } from "@/lib/assistant/prompt";
import { clip, toolsFor } from "@/lib/assistant/tools";

// Gemini can be slow when it is busy, and an answer may take several steps.
export const maxDuration = 300;

// Only user and assistant turns are accepted: instructions always come from the server.
const Body = z.object({
  messages: z.array(z.looseObject({ role: z.enum(["user", "assistant"]), parts: z.array(z.looseObject({ type: z.string() })) })).min(1).max(80),
  page: z.string().max(200).regex(/^\/[\w\-/.]*$/).nullish(),
});

export async function POST(req: Request) {
  try {
    const caller = callerFrom(await requireRole(["admin", "supervisor", "rider"]), "chat");
    if (!chatEnabled()) return Response.json({ error: "Chat is not connected yet. Add GEMINI_API_KEY in Vercel and redeploy." }, { status: 503 });
    const raw = await req.text();
    if (raw.length > 400_000) return Response.json({ error: "This conversation is too long. Start a new one." }, { status: 413 });
    const { messages, page } = Body.parse(JSON.parse(raw));

    const available = toolsFor(caller);
    const tools: ToolSet = Object.fromEntries(available.map(([name, t]) => [name, tool({ description: t.description, inputSchema: t.input, execute: async (input) => clip(await t.run(caller, input), 24_000) })]));
    const agent = new ToolLoopAgent({
      model: chatModel(),
      instructions: systemPrompt(caller, page ?? null),
      tools,
      stopWhen: isStepCount(12),
      toolApproval: Object.fromEntries(available.filter(([, t]) => t.confirm).map(([name]) => [name, "user-approval" as const])),
      // Binds each on-screen confirmation to the exact call the server proposed.
      experimental_toolApprovalSecret: process.env.ASSISTANT_SECRET,
    });
    return await createAgentUIStreamResponse({
      agent, uiMessages: messages, abortSignal: req.signal,
      onError: (e) => {
        console.error("assistant chat", e);
        const m = e instanceof Error ? e.message : String(e);
        return /quota|rate.?limit|429/i.test(m) ? "Gemini's usage limit was reached. Wait a minute and try again." : /api.?key|401|403/i.test(m) ? "Gemini refused the API key. Check GEMINI_API_KEY in Vercel." : m.slice(0, 300);
      },
    });
  } catch (e) { return handleError(e); }
}
