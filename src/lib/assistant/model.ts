import "server-only";
import { createGoogle } from "@ai-sdk/google";

const key = () => (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_API_KEY)?.trim() || null;
export const chatEnabled = () => !!key();
export const chatModelId = () => process.env.ASSISTANT_MODEL?.trim() || "gemini-3.8-flash";
export const chatModel = () => createGoogle({ apiKey: key()! })(chatModelId());
