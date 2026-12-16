import { answerCheck } from "@/lib/assistant/confirm";
import { readToken } from "@/lib/assistant/token";
import { clip, runTool, TOOLS, type Caller } from "@/lib/assistant/tools";

export const maxDuration = 30;
interface VapiCall { id: string; name?: string; arguments?: unknown; function?: { name?: string; arguments?: unknown } }

/**
 * Tool webhook called by Vapi during a voice call. There is no Clerk session here: the signed token
 * placed in the assistant's tool headers says who is calling and what they may do.
 */
export async function POST(req: Request) {
  const token = req.headers.get("x-doorproof-call");
  const staff = readToken<{ caller: Caller }>("voice-staff", token);
  const customer = staff ? null : readToken<{ verificationId: string }>("customer", token);
  if (!staff && !customer) return Response.json({ error: "Invalid or expired call token" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { message?: { type?: string; toolCallList?: VapiCall[] } } | null;
  if (body?.message?.type !== "tool-calls") return Response.json({ results: [] });

  const results = await Promise.all((body.message.toolCallList ?? []).slice(0, 5).map(async (call) => {
    const name = call.function?.name ?? call.name ?? "";
    try {
      const rawArgs = call.function?.arguments ?? call.arguments ?? {};
      const args = typeof rawArgs === "string" ? JSON.parse(rawArgs || "{}") : rawArgs;
      let out: unknown;
      if (customer) {
        if (name !== "record_answer" || (args.answer !== "yes" && args.answer !== "no")) throw new Error("Only a yes or no answer can be recorded");
        out = await answerCheck(token!, args.answer, "voice");
      } else if (TOOLS[name]?.confirm) {
        // Speech can be misheard, so changes are only prepared here. The signed-in user confirms on screen.
        out = "Prepared and shown on screen, NOT done yet. Ask the user to check it and tap Confirm.";
      } else out = clip(await runTool(staff!.caller, name, args), 8000);
      return { toolCallId: call.id, name, result: typeof out === "string" ? out : JSON.stringify(out) };
    } catch (e) {
      return { toolCallId: call.id, name, error: (e as Error).message.replace(/\s+/g, " ").slice(0, 300) };
    }
  }));
  return Response.json({ results });
}
