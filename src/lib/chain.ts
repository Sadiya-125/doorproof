import { createHash } from "node:crypto";

export const GENESIS = "0".repeat(64);

export function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj).sort().filter((k) => obj[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`).join(",")}}`;
}

export function computeHash(prevHash: string, payload: unknown): string {
  return createHash("sha256").update(prevHash + "|" + canonical(payload)).digest("hex");
}

export interface ChainRow { seq: number; prevHash: string; hash: string; payload: unknown }
export interface ChainVerification { valid: boolean; checked: number; firstBrokenSeq: number | null; problems: { seq: number; issue: string }[] }

export function verifyChain(rows: ChainRow[]): ChainVerification {
  const problems: { seq: number; issue: string }[] = [];
  let prev = GENESIS;
  for (const r of [...rows].sort((a, b) => a.seq - b.seq)) {
    if (r.prevHash !== prev) problems.push({ seq: r.seq, issue: "Previous-hash link broken (record inserted, removed or reordered)" });
    const recomputed = computeHash(r.prevHash, r.payload);
    if (recomputed !== r.hash) problems.push({ seq: r.seq, issue: "Content hash mismatch: record was modified after it was written" });
    prev = r.hash;
  }
  return { valid: problems.length === 0, checked: rows.length, firstBrokenSeq: problems[0]?.seq ?? null, problems };
}
