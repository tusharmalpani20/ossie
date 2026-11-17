import { expect, test } from "bun:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { bindTool, createAuthorizedMcpRouter } from "./server";
import type { ToolId } from "./policy";

type Principal = { name: string; canRead: boolean };

test("the SDK discovers tools per request and denies stale direct calls before service dispatch", async () => {
  let calls = 0;
  const router = createAuthorizedMcpRouter([
    bindTool<Principal, "fetch">("fetch", {
      authorize: async principal => {
        if (principal.name === "broken") throw new Error("private database fixture details");
        return principal.canRead;
      },
      run: async (principal, input) => {
        calls++;
        return { content: [{ type: "text", text: JSON.stringify({ name: principal.name, input }) }] };
      },
    }),
  ]);
  const visible = new Set<ToolId>(["fetch"]);
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      // The fixture sets the principal directly. Application authentication
      // must never trust this header to identify a connection.
      const name = request.headers.get("x-fixture-owner") ?? "first";
      return router.fetch(request, {
        principal: { name, canRead: name === "first" },
        authInfo: { token: "fixture", clientId: name, scopes: [] },
        visibleTools: name === "hidden" ? new Set() : visible,
      });
    },
  });
  const clients = ["first", "denied", "hidden", "broken"].map(name => ({
    client: new Client({ name, version: "0.0.0" }),
    transport: new StreamableHTTPClientTransport(new URL("/mcp", server.url), {
      requestInit: { headers: { "x-fixture-owner": name } },
    }),
  }));
  try {
    await Promise.all(clients.map(({ client, transport }) => client.connect(transport)));
    const [first, denied, hidden, broken] = clients.map(entry => entry.client);
    expect((await first.listTools()).tools[0]?.inputSchema.type).toBe("object");
    expect((await hidden.listTools()).tools).toEqual([]);
    expect((await denied.callTool({ name: "fetch", arguments: { id: "source" } })).isError).toBe(true);
    const failure = await broken.callTool({ name: "fetch", arguments: { id: "source" } });
    expect(failure.isError).toBe(true);
    expect(JSON.stringify(failure)).not.toContain("private database fixture details");
    const result = await first.callTool({ name: "fetch", arguments: { id: "source" } });
    expect(result.content).toEqual([{ type: "text", text: '{"name":"first","input":{"id":"source"}}' }]);
    expect(calls).toBe(1);
  } finally {
    await Promise.all(clients.map(({ client }) => client.close()));
    await router.close();
    server.stop(true);
  }
});
