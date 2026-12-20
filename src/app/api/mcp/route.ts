import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticateBearer } from "@/lib/api-token";
import { createMcpServer } from "@/lib/mcp/server";
import { rateLimit } from "@/lib/rate-limit";

/**
 * MCP endpoint (Streamable HTTP, stateless). Authenticated only by a personal access
 * token in the Authorization header: no cookies are read, so browsers cannot be tricked
 * into calling it on a user's behalf.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY_BYTES = 20 * 1024 * 1024; // CV uploads travel as base64
const PER_MINUTE = 120;

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });

const rpcError = (status: number, message: string, headers?: Record<string, string>) =>
  json(status, { jsonrpc: "2.0", error: { code: -32000, message }, id: null }, headers);

async function handle(req: Request): Promise<Response> {
  // Throttle unauthenticated probing before touching the database.
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const probe = rateLimit(`mcp-ip:${ip}`, 600, 60_000);
  if (!probe.ok) return rpcError(429, "Too many requests.", { "Retry-After": String(probe.retryAfterSec) });

  const auth = await authenticateBearer(req.headers.get("authorization"));
  if (!auth) {
    return rpcError(401, "Missing or invalid token. Create one in Settings → API & MCP.", {
      "WWW-Authenticate": 'Bearer realm="portfolio-mcp"',
    });
  }
  const limit = rateLimit(`mcp-token:${auth.tokenId}`, PER_MINUTE, 60_000);
  if (!limit.ok) return rpcError(429, "Rate limit exceeded.", { "Retry-After": String(limit.retryAfterSec) });

  if (req.method !== "POST") {
    // Stateless server: no standalone SSE stream and no sessions to delete.
    return rpcError(405, "Method not allowed. Use POST.", { Allow: "POST" });
  }
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return rpcError(413, "Request too large.");
  }

  const server = createMcpServer(auth);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    // Per-request instance: release it once the response object is built.
    transport.close().catch(() => {});
  }
}

export { handle as POST, handle as GET, handle as DELETE };
