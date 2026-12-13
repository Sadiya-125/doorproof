import type { DB } from "./db";
import { communicationLogs } from "./db/schema";
import { newId } from "./ids";
import { testRecipient, twilioPost } from "./twilio";

/** WhatsApp sender. TWILIO_PHONE_NUMBER is accepted as an alias. */
const whatsappFrom = () => process.env.TWILIO_WHATSAPP_NUMBER || process.env.TWILIO_PHONE_NUMBER;
export const twilioMode: "live" | "simulated" =
  process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && whatsappFrom() ? "live" : "simulated";

/** Sends via Twilio REST when credentials exist; otherwise records a clearly labelled simulated message. */
export async function sendMessage(db: DB, m: { shipmentId: string | null; channel: "whatsapp" | "sms"; to: string; body: string; at?: Date; forceSimulated?: boolean }) {
  let status = "simulated-delivered";
  let providerId: string | null = null;
  let mode: "live" | "simulated" = m.forceSimulated ? "simulated" : twilioMode;
  if (mode === "live") {
    try {
      const from = whatsappFrom()!;
      const to = testRecipient() ?? m.to;
      const r = await twilioPost("Messages.json", {
        To: m.channel === "whatsapp" ? `whatsapp:${to}` : to,
        From: m.channel === "whatsapp" ? (from.startsWith("whatsapp:") ? from : `whatsapp:${from}`) : from.replace(/^whatsapp:/, ""),
        Body: m.body,
      });
      status = r.status;
      providerId = r.sid;
    } catch (err) {
      status = `failed: ${(err as Error).message}`;
    }
  } else mode = "simulated";
  await db.insert(communicationLogs).values({ id: newId("msg"), shipmentId: m.shipmentId, channel: m.channel, recipient: m.to, body: m.body, mode, status, providerId, createdAt: m.at ?? new Date() });
  return { mode, status };
}
