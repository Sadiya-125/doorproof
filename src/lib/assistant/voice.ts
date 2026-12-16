import "server-only";
import { z } from "zod";
import { signToken, tokensEnabled } from "./token";
import { toolsFor, type Caller } from "./tools";
import { systemPrompt } from "./prompt";
import type { PendingCheck } from "./confirm";

/** The placeholder from .env.example counts as "not set". */
const vapiKey = () => { const k = process.env.NEXT_PUBLIC_VAPI_WEB_TOKEN?.trim(); return k && !/^(your|paste|<)/i.test(k) ? k : null; };
export const voiceEnabled = () => !!vapiKey() && tokensEnabled();
const OPS_MINUTES = 10;

// Vapi calls our tools from its own servers, so it needs a public address. The signed token tells us whose call it is.
const server = (origin: string, token: string) => ({ url: `${origin}/api/assistant/voice/tools`, timeoutSeconds: 20, headers: { "x-doorproof-call": token } });
const jsonSchema = (s: z.ZodObject) => { const j = z.toJSONSchema(s, { io: "input" }) as Record<string, unknown>; delete j.$schema; delete j.additionalProperties; return j; };
const base = {
  // Version 2 voices follow the language of each reply. The transcriber handles English and Hindi mixed in one sentence.
  voice: { provider: "vapi", voiceId: "Naina", version: "2", language: "auto" },
  transcriber: { provider: "deepgram", model: "nova-3", language: "multi", endpointing: 300 },
  clientMessages: ["transcript", "tool-calls", "status-update", "speech-update"],
  serverMessages: [],
  artifactPlan: { recordingEnabled: false },
};

/** Voice assistant for a signed-in user: the same tools, roles and rules as the chat. */
export function staffAssistant(c: Caller, page: string | null, origin: string) {
  const srv = server(origin, signToken("voice-staff", { caller: c }, (OPS_MINUTES + 2) * 60));
  return {
    ...base,
    name: "DoorProof assistant",
    firstMessage: c.role === "rider" ? "DoorProof here. Which shipment are you at?" : "DoorProof here. What would you like to know?",
    maxDurationSeconds: OPS_MINUTES * 60,
    model: {
      provider: "openai", model: "gpt-4.1", temperature: 0.2,
      messages: [{ role: "system", content: systemPrompt(c, page) }],
      tools: toolsFor(c).map(([name, t]) => ({ type: "function", server: srv, function: { name, description: t.description, parameters: jsonSchema(t.input) } })),
    },
  };
}

/** Voice assistant for a customer answering a pending check. It can do exactly one thing: record their answer. */
export function customerAssistant(p: PendingCheck, token: string, origin: string) {
  return {
    ...base,
    name: "DoorProof customer check",
    firstMessage: `Namaste ${p.firstName}, this is Blue Dart's automated assistant, calling about your ${p.item} shipment. ${p.question} You can answer in English or Hindi.`,
    maxDurationSeconds: 180,
    model: {
      provider: "openai", model: "gpt-4.1", temperature: 0.2,
      messages: [{ role: "system", content: [
        `You are Blue Dart's automated assistant on a short voice call with a customer, ${p.firstName}. The rider reports the shipment (${p.item}, ending ${p.awb.slice(-6)}) was ${p.claim === "DELIVERED" ? "delivered" : "not delivered because nobody was available"}.`,
        `You asked exactly this question: "${p.question}" Find out whether the answer is yes or no. Reply in the language the customer last used: English, Hindi or Hinglish (the two mixed), in one or two short sentences. Write Hindi words in Devanagari and English words in Latin letters. Keep Hindi simple and everyday.`,
        `When the answer is clear, repeat it back and ask if that is right. Once they agree, call record_answer, tell them the result it returns, thank them and say goodbye. If the customer is unsure, suggest asking others in the household, and do not record anything.`,
        `Never ask for an OTP, payment, card or bank details. Do not promise refunds or delivery times, and do not discuss the rider. Anything else: say a supervisor will follow up.`,
      ].join("\n\n") }],
      tools: [{ type: "function", server: server(origin, token), function: { name: "record_answer", description: "Record the customer's confirmed answer to the question.", parameters: { type: "object", properties: { answer: { type: "string", enum: ["yes", "no"], description: `Answer to: ${p.question}` } }, required: ["answer"] } } }],
    },
  };
}
