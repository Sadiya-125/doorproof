import { z } from "zod";
import { handleError } from "@/lib/api";
import { answerCheck, loadCheck } from "@/lib/assistant/confirm";
import { customerAssistant, voiceEnabled } from "@/lib/assistant/voice";
import { requestOrigin } from "@/lib/comm";

// Public, but only useful with the signed link sent to the customer's WhatsApp.
export async function POST(req: Request, ctx: RouteContext<"/api/confirm/[token]">) {
  try {
    const { token } = await ctx.params;
    const { answer } = z.object({ answer: z.enum(["yes", "no"]) }).parse(await req.json());
    return Response.json({ message: await answerCheck(token, answer, "link") });
  } catch (e) { return handleError(e); }
}

/** Voice assistant definition for this one check. */
export async function GET(_req: Request, ctx: RouteContext<"/api/confirm/[token]">) {
  try {
    const { token } = await ctx.params;
    const check = await loadCheck(token), origin = await requestOrigin();
    if (!check || check.state !== "PENDING") return Response.json({ error: "There is nothing to answer on this link" }, { status: 404 });
    if (!voiceEnabled() || !origin) return Response.json({ error: "Voice is not available. Please use the buttons." }, { status: 503 });
    return Response.json({ assistant: customerAssistant(check, token, origin) });
  } catch (e) { return handleError(e); }
}
