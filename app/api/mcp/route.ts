import { createHash, timingSafeEqual } from "node:crypto";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { originFrom } from "@/lib/base-url";
import { buildMcpServer } from "@/lib/mcp/server";

export const runtime = "nodejs";
export const maxDuration = 60;

// Stateless Streamable HTTP: a fresh server per request, so it runs on serverless functions with no session store.
// The SDK serves both the 2026-07-28 protocol and 2025-era clients from this one handler.
const mcp = createMcpHandler((ctx) => buildMcpServer(originFrom(ctx.requestInfo?.headers ?? new Headers())), {
  maxSubscriptions: 0, // nothing to subscribe to, and an open stream would only run into the function time limit
  maxRequestBodySize: 1024 * 1024,
  onerror: (e) => console.error("MCP request error:", e.message),
});

function authorized(request: Request): boolean {
  const expected = process.env.MCP_ACCESS_TOKEN;
  if (!expected) return true;
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? new URL(request.url).searchParams.get("key") ?? "";
  const digest = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

async function handle(request: Request): Promise<Response> {
  if (!authorized(request)) {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32001, message: "This Policy Lab server needs an access token. Send it as a Bearer token or add ?key=YOUR_TOKEN to the URL." } },
      { status: 401 },
    );
  }
  return mcp.fetch(request);
}

export { handle as GET, handle as POST, handle as DELETE };
