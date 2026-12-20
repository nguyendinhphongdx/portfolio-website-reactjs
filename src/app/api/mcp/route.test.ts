import { beforeEach, describe, expect, it, vi } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { resetRateLimits } from "@/lib/rate-limit";

vi.mock("@/lib/api-token", () => ({
  authenticateBearer: async (h: string | null) =>
    h === "Bearer pfk_good" ? { userId: "u1", scope: "write", tokenId: "t1" } : null,
}));
vi.mock("@/lib/mcp/server", () => ({
  createMcpServer: () => {
    const s = new McpServer({ name: "t", version: "1" });
    s.registerTool("ping", { inputSchema: { n: z.number() } }, async ({ n }) => ({ content: [{ type: "text", text: `pong ${n}` }] }));
    return s;
  },
}));

import { GET, POST } from "./route";

const rpc = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
    body: JSON.stringify(body),
  });
const good = { Authorization: "Bearer pfk_good" };

beforeEach(() => resetRateLimits());

describe("/api/mcp", () => {
  it("rejects requests without a valid token", async () => {
    for (const h of [{}, { Authorization: "Bearer pfk_bad" }, { Authorization: "Bearer " }] as Record<string, string>[]) {
      const res = await POST(rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, h));
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toMatch(/Bearer/);
    }
  });

  it("does not accept GET/DELETE (stateless server)", async () => {
    const res = await GET(new Request("http://localhost/api/mcp", { headers: good }));
    expect(res.status).toBe(405);
  });

  it("serves initialize, tools/list and tools/call as JSON", async () => {
    const init = await POST(
      rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "c", version: "1" } } }, good)
    );
    expect(init.status).toBe(200);
    expect((await init.json()).result.serverInfo.name).toBe("t");

    const list = await POST(rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" }, good));
    expect((await list.json()).result.tools.map((t: { name: string }) => t.name)).toEqual(["ping"]);

    const callRes = await POST(rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "ping", arguments: { n: 7 } } }, good));
    expect((await callRes.json()).result.content[0].text).toBe("pong 7");
  });

  it("returns a JSON-RPC error for malformed input instead of crashing", async () => {
    const res = await POST(new Request("http://localhost/api/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...good }, body: "{nope" }));
    expect(res.status).toBeLessThan(500);
  });

  it("rate limits per token", async () => {
    let last = 200;
    for (let i = 0; i < 125; i++) last = (await POST(rpc({ jsonrpc: "2.0", id: i, method: "tools/list" }, good))).status;
    expect(last).toBe(429);
  });
});
