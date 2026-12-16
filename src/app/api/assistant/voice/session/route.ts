import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { handleError } from "@/lib/api";
import { callerFrom } from "@/lib/assistant/caller";
import { staffAssistant, voiceEnabled } from "@/lib/assistant/voice";
import { requestOrigin } from "@/lib/comm";

const Body = z.object({ page: z.string().max(200).regex(/^\/[\w\-/.]*$/).nullish() });

// Returns the voice assistant definition for the signed-in user, with a short-lived token for its tool calls.
export async function POST(req: Request) {
  try {
    const caller = callerFrom(await requireRole(["admin", "supervisor", "rider"]), "voice");
    if (!voiceEnabled()) return Response.json({ error: "Voice is not connected. Set NEXT_PUBLIC_VAPI_WEB_TOKEN and ASSISTANT_SECRET." }, { status: 503 });
    const { page } = Body.parse(await req.json());
    const origin = await requestOrigin();
    if (!origin) return Response.json({ error: "Voice needs a public address, so it works on the deployed site and not on localhost." }, { status: 503 });
    return Response.json({ assistant: staffAssistant(caller, page ?? null, origin) });
  } catch (e) { return handleError(e); }
}
