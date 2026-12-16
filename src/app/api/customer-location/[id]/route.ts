import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { handleError } from "@/lib/api";
import { explainTwilioStatus } from "@/lib/comm";
import { requestLocation, sharedLocation, simulateLocation } from "@/lib/customer-location";
import { getDb } from "@/lib/db";

const Body = z.object({ action: z.enum(["request", "simulate"]) });

// The customer's current position for the rider app. Only the people delivering may read it.
export async function GET(_req: Request, ctx: RouteContext<"/api/customer-location/[id]">) {
  try {
    await requireRole(["rider", "admin"]);
    return Response.json({ location: await sharedLocation(await getDb(), (await ctx.params).id) });
  } catch (e) { return handleError(e); }
}

// Asks the customer to share their location, or places a labelled simulated one for a demonstration.
export async function POST(req: Request, ctx: RouteContext<"/api/customer-location/[id]">) {
  try {
    const s = await requireRole(["rider", "admin"]);
    const { id } = await ctx.params, { action } = Body.parse(await req.json()), db = await getDb();
    if (action === "simulate") {
      await simulateLocation(db, id, s.actor);
      return Response.json({ location: await sharedLocation(db, id) });
    }
    const r = await requestLocation(db, { shipmentId: id, actor: s.actor, localOrigin: new URL(req.url).origin });
    // Like the OTP, the link is returned only when WhatsApp is not connected. Otherwise only the customer gets it.
    return Response.json({ mode: r.mode, problem: explainTwilioStatus(r.status), simulatedLink: r.mode === "simulated" ? r.link : undefined });
  } catch (e) { return handleError(e); }
}
