import { cookies } from "next/headers";
import { z } from "zod";
import { AuthError, clerkEnabled, getAccount } from "@/lib/auth";
import { handleError } from "@/lib/api";
import { homeFor } from "@/lib/roles";
import { chooseRole } from "@/lib/team";

const Body = z.object({ role: z.enum(["admin", "supervisor", "rider"]) });

// First-time role choice. With Clerk it is written to the account once; in local mode it only sets a cookie.
export async function POST(req: Request) {
  try {
    const account = await getAccount();
    if (!account) throw new AuthError(401, "Not signed in");
    const { role } = Body.parse(await req.json());
    if (!clerkEnabled) {
      (await cookies()).set("dp_role", role, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 });
      return Response.json({ state: "assigned", home: homeFor(role) });
    }
    return Response.json({ state: await chooseRole(account, role), home: homeFor(role) });
  } catch (e) { return handleError(e); }
}
