import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { handleError } from "@/lib/api";
import { callerFrom } from "@/lib/assistant/caller";
import { clip, runTool, TOOLS } from "@/lib/assistant/tools";

export const maxDuration = 30;
const Body = z.object({ tool: z.string().max(60), input: z.record(z.string(), z.unknown()) });

// Runs an action prepared by the voice assistant, after the signed-in user taps Confirm.
export async function POST(req: Request) {
  try {
    const caller = callerFrom(await requireRole(["admin", "supervisor", "rider"]), "voice");
    const { tool, input } = Body.parse(await req.json());
    if (!TOOLS[tool]?.confirm) return Response.json({ error: "Not an action" }, { status: 400 });
    return Response.json({ result: clip(await runTool(caller, tool, input), 4000) });
  } catch (e) { return handleError(e); }
}
