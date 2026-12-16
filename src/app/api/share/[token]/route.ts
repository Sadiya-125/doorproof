import { z } from "zod";
import { handleError } from "@/lib/api";
import { clearLocation, saveLocation } from "@/lib/customer-location";
import { getDb } from "@/lib/db";
import { readShare } from "@/lib/share";

const Body = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracyM: z.number().min(0).max(100_000) });
const gone = () => Response.json({ error: "This link has expired or the delivery is finished.", ended: true }, { status: 410 });

// Public, but only useful with the signed link sent to the customer's WhatsApp.
export async function POST(req: Request, ctx: RouteContext<"/api/share/[token]">) {
  try {
    const s = await readShare((await ctx.params).token);
    if (!s?.open) return gone();
    await saveLocation(await getDb(), { shipmentId: s.id, ...Body.parse(await req.json()), source: "device", actor: "customer:share" });
    return Response.json({ ok: true });
  } catch (e) { return handleError(e); }
}

/** The customer stops sharing. */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/share/[token]">) {
  try {
    const s = await readShare((await ctx.params).token);
    if (!s) return gone();
    await clearLocation(await getDb(), s.id);
    return Response.json({ ok: true });
  } catch (e) { return handleError(e); }
}
