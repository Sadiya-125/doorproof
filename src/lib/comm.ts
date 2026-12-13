import type { DB } from "./db";
import { communicationLogs } from "./db/schema";
import { newId } from "./ids";

export const twilioMode: "live" | "simulated" =
  process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_WHATSAPP_NUMBER ? "live" : "simulated";

/** Sends via Twilio REST when credentials exist; otherwise records a clearly labelled simulated message. */
export async function sendMessage(db: DB, m: { shipmentId: string | null; channel: "whatsapp" | "sms"; to: string; body: string; at?: Date; forceSimulated?: boolean }) {
  let status = "simulated-delivered";
  let providerId: string | null = null;
  let mode: "live" | "simulated" = m.forceSimulated ? "simulated" : twilioMode;
  if (mode === "live") {
    try {
      const sid = process.env.TWILIO_ACCOUNT_SID!;
      const from = process.env.TWILIO_WHATSAPP_NUMBER!;
      const body = new URLSearchParams({
        To: m.channel === "whatsapp" ? `whatsapp:${m.to}` : m.to,
        From: m.channel === "whatsapp" ? (from.startsWith("whatsapp:") ? from : `whatsapp:${from}`) : from.replace(/^whatsapp:/, ""),
        Body: m.body,
      });
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: "POST",
        headers: { Authorization: "Basic " + Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
      const json = (await res.json()) as { sid?: string; status?: string; message?: string };
      status = res.ok ? json.status ?? "queued" : `failed: ${json.message ?? res.status}`;
      providerId = json.sid ?? null;
    } catch (err) {
      status = `failed: ${(err as Error).message}`;
    }
  } else mode = "simulated";
  await db.insert(communicationLogs).values({ id: newId("msg"), shipmentId: m.shipmentId, channel: m.channel, recipient: m.to, body: m.body, mode, status, providerId, createdAt: m.at ?? new Date() });
  return { mode, status };
}
