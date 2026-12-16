import type { DB } from "./db";
import { communicationLogs } from "./db/schema";
import { newId } from "./ids";
import { e164, testRecipient, twilioPost } from "./twilio";

/** WhatsApp sender. TWILIO_PHONE_NUMBER is accepted as an alias. */
const whatsappFrom = () => e164(process.env.TWILIO_WHATSAPP_NUMBER || process.env.TWILIO_PHONE_NUMBER);
export const twilioMode: "live" | "simulated" =
  process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && whatsappFrom() ? "live" : "simulated";

/** Public origin of the current request, for callbacks and customer links. Null on localhost and outside a request (seeding). */
export async function requestOrigin(): Promise<string | null> {
  try {
    const { headers } = await import("next/headers");
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    if (!host || /^(localhost|127\.)/.test(host)) return null;
    return `${h.get("x-forwarded-proto") ?? "https"}://${host}`;
  } catch { return null; }
}

/** Plain-language meaning of the Twilio errors a WhatsApp sandbox sender actually hits. */
export function explainTwilioStatus(status: string): string | null {
  const code = status.match(/(\d{5})/)?.[1];
  const known: Record<string, string> = {
    "63015": "This phone has not joined the Twilio WhatsApp sandbox of this account. Send the join code to +1 415 523 8886 again.",
    "63016": "Outside the 24-hour window. Send any WhatsApp message to the sandbox number, then try again.",
    "63003": "WhatsApp could not reach this number. Check it is a WhatsApp number in +91 format.",
    "63007": "The WhatsApp sender number is not set up on this Twilio account.",
    "21211": "The recipient phone number is invalid.",
    "21608": "Trial accounts can only send to verified numbers.",
  };
  if (code && known[code]) return known[code];
  if (/failed|undelivered/i.test(status)) return "Twilio could not deliver this message.";
  return null;
}

/** Sends via Twilio REST when credentials exist; otherwise records a clearly labelled simulated message. */
export async function sendMessage(db: DB, m: { shipmentId: string | null; channel: "whatsapp" | "sms"; to: string; body: string; at?: Date; forceSimulated?: boolean; /** Text stored in the log instead of body, e.g. with a secret code masked. */ logBody?: string }) {
  let status = "simulated-delivered";
  let providerId: string | null = null;
  let mode: "live" | "simulated" = m.forceSimulated ? "simulated" : twilioMode;
  if (mode === "live") {
    try {
      const from = whatsappFrom()!;
      const to = testRecipient() ?? e164(m.to)!;
      const base = await requestOrigin();
      const r = await twilioPost("Messages.json", {
        To: m.channel === "whatsapp" ? `whatsapp:${to}` : to,
        From: m.channel === "whatsapp" ? `whatsapp:${from}` : from,
        Body: m.body,
        // Twilio reports the final outcome (delivered, read, failed with an error code) to this URL.
        ...(base ? { StatusCallback: `${base}/api/twilio/message-status` } : {}),
      });
      status = r.status;
      providerId = r.sid;
    } catch (err) {
      status = `failed: ${(err as Error).message}`;
    }
  } else mode = "simulated";
  await db.insert(communicationLogs).values({ id: newId("msg"), shipmentId: m.shipmentId, channel: m.channel, recipient: m.to, body: m.logBody ?? m.body, mode, status, providerId, createdAt: m.at ?? new Date() });
  return { mode, status };
}
