import { z } from "zod";
import { clerkEnabled, requireRole } from "@/lib/auth";
import { handleError } from "@/lib/api";
import { setMemberRole } from "@/lib/team";

const Body = z.object({ userId: z.string().regex(/^user_\w+$/), role: z.enum(["admin", "supervisor", "rider"]).nullable() });

// An administrator approves, changes or declines someone's role.
export async function POST(req: Request) {
  try {
    const s = await requireRole(["admin"]);
    if (!clerkEnabled) return Response.json({ error: "Team roles need Clerk sign-in" }, { status: 503 });
    const { userId, role } = Body.parse(await req.json());
    await setMemberRole(s, userId, role);
    return Response.json({ ok: true });
  } catch (e) { return handleError(e); }
}
