import "server-only";
import { createMCPClient } from "@ai-sdk/mcp";
import { dbMode } from "../db";

/** The MCP server works on the Neon project, so it is only offered when the app itself runs on Neon. */
export const neonMcpEnabled = dbMode === "neon" && !!process.env.NEON_API_KEY && !!process.env.NEON_PROJECT_ID;

/**
 * Each access level is fixed in the connection URL, which Neon enforces on its side:
 *  - read:  read-only transaction, as the assistant_reader role
 *  - write: as the assistant_writer role (see scripts/assistant-roles.ts for its grants)
 *  - admin: read-only management tools (diagnostics, query plans); never given model-written SQL
 */
const ACCESS = {
  read: "readonly=true&roleName=assistant_reader",
  write: "roleName=assistant_writer",
  admin: "readonly=true",
} as const;

export async function neonMcp(access: keyof typeof ACCESS, tool: string, args: Record<string, unknown> = {}): Promise<unknown> {
  if (!neonMcpEnabled) throw new Error("The Neon MCP connection is not configured");
  const client = await createMCPClient({
    transport: {
      type: "http",
      url: `https://mcp.neon.tech/mcp?projectId=${encodeURIComponent(process.env.NEON_PROJECT_ID!)}&secrets=none&${ACCESS[access]}`,
      headers: { Authorization: `Bearer ${process.env.NEON_API_KEY}` },
      redirect: "error",
    },
  });
  try {
    const branch = process.env.NEON_BRANCH_ID ? { branch_id: process.env.NEON_BRANCH_ID } : {};
    const res = (await client.callTool({ name: tool, arguments: { ...args, ...branch } })) as { isError?: boolean; content?: { type: string; text?: string }[] };
    const text = (res.content ?? []).map((c) => c.text ?? "").join("\n");
    if (res.isError) throw new Error(text.replace(/^NeonDbError:\s*/, "") || "Neon MCP returned an error");
    try { return JSON.parse(text); } catch { return text; }
  } finally {
    await client.close().catch(() => undefined);
  }
}
