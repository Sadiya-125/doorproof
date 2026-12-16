import "server-only";
import { createGoogle } from "@ai-sdk/google";
import { wrapLanguageModel, type LanguageModelMiddleware } from "ai";

const key = () => (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_API_KEY)?.trim() || null;
export const chatEnabled = () => !!key();
export const chatModelId = () => process.env.ASSISTANT_MODEL?.trim() || "gemini-3.8-flash";
/** Smaller and much easier to reach when Google's main models are overloaded. */
const BACKUP_MODEL = "gemini-3.5-flash-lite";

const ANSWER_WITHIN_MS = 8_000;
const REST_MS = 5 * 60_000;
/** An overloaded model can fail a few words in, so this much is held back before anything is shown. */
const HOLD_CHARS = 60;
// After a failure this server instance goes straight to the backup for a few minutes, so people do not wait each time.
let restUntil = 0;

type Streamed = Awaited<ReturnType<NonNullable<LanguageModelMiddleware["wrapStream"]>>>;

/** Reads the opening of an answer. Throws if it fails there; otherwise returns the whole stream, opening included. */
async function settled(r: Streamed): Promise<Streamed> {
  const reader = r.stream.getReader();
  const held: Awaited<ReturnType<typeof reader.read>>["value"][] = [];
  let chars = 0, ended = false;
  while (!ended && chars < HOLD_CHARS) {
    const { done, value } = await reader.read();
    if (done) { ended = true; break; }
    if (value.type === "error") { void reader.cancel(); throw value.error; }
    held.push(value);
    if (value.type === "text-delta") chars += value.delta.length;
    if (value.type === "tool-call" || value.type === "finish") break;
  }
  const stream: Streamed["stream"] = new ReadableStream({
    async pull(c) {
      const next = held.shift();
      if (next) return c.enqueue(next);
      const { done, value } = ended ? { done: true as const, value: undefined } : await reader.read();
      if (done) return c.close();
      // Too late to switch for this answer, but the next one should not hit the same problem.
      if (value.type === "error") restUntil = Date.now() + REST_MS;
      c.enqueue(value);
    },
    cancel: (reason) => reader.cancel(reason),
  });
  return { ...r, stream };
}

/** The chosen Gemini model, switching to the backup when it is overloaded, out of quota or does not answer in time. */
export function chatModel() {
  const google = createGoogle({ apiKey: key()! });
  const backup = google(BACKUP_MODEL);
  const middleware: LanguageModelMiddleware = {
    specificationVersion: "v4",
    wrapStream: async ({ model, params }) => {
      if (Date.now() >= restUntil) {
        const late = new AbortController();
        const timer = setTimeout(() => late.abort(new Error("No answer in time")), ANSWER_WITHIN_MS);
        try {
          return await settled(await model.doStream({ ...params, abortSignal: params.abortSignal ? AbortSignal.any([params.abortSignal, late.signal]) : late.signal }));
        } catch (e) {
          if (params.abortSignal?.aborted) throw e;
          console.warn(`assistant: ${model.modelId} unavailable, using ${BACKUP_MODEL}:`, e instanceof Error ? e.message.slice(0, 160) : JSON.stringify(e)?.slice(0, 160));
          restUntil = Date.now() + REST_MS;
        } finally { clearTimeout(timer); }
      }
      return backup.doStream(params);
    },
  };
  return wrapLanguageModel({ model: google(chatModelId()), middleware });
}
