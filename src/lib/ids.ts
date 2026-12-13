let generator: ((prefix: string) => string) | null = null;

/** Random IDs normally; deterministic IDs while the reference dataset is being seeded. */
export function newId(prefix: string): string {
  if (generator) return generator(prefix);
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

export async function withSeededIds<T>(fn: () => Promise<T>): Promise<T> {
  const counters = new Map<string, number>();
  generator = (prefix) => {
    const n = (counters.get(prefix) ?? 0) + 1;
    counters.set(prefix, n);
    return `${prefix}_seed${String(n).padStart(4, "0")}`;
  };
  try { return await fn(); } finally { generator = null; }
}

export function istHour(d: Date): number {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }).format(d)) % 24;
}
