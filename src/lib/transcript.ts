export interface Turn { role: "user" | "assistant"; text: string; partial: string }

/** Speech arrives in fragments. Joins them with one space, and none before closing punctuation. */
const join = (a: string, b: string) => !a || !b ? a || b : /^[,.;:!?%)।]/.test(b) ? a + b : `${a} ${b}`;
export const turnText = (t: Turn) => join(t.text, t.partial);

/**
 * Adds one transcript fragment. Everything a speaker says until the other one speaks is a single turn.
 * Partial fragments replace each other until the final one arrives.
 */
export function addFragment(turns: Turn[], role: Turn["role"], raw: string, final: boolean): Turn[] {
  const said = raw.replace(/\s+/g, " ").trim();
  const n = turns.length;
  // When the two overlap, the final fragment can arrive after the other speaker has started.
  const at = turns[n - 1]?.role === role ? n - 1 : turns[n - 2]?.role === role && turns[n - 2].partial ? n - 2 : -1;
  if (at < 0) return said ? [...turns, { role, text: final ? said : "", partial: final ? "" : said }] : turns;
  const t = turns[at];
  const next: Turn = { role, text: final ? join(t.text, said) : t.text, partial: final ? "" : said };
  return turns.map((x, i) => (i === at ? next : x));
}
