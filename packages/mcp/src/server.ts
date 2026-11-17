import { createMcpHandler, McpServer, type AuthInfo, type CallToolResult, type ToolAnnotations, type ServerContext, type StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import { toolInputs, type ToolInput } from "./contracts";
import { toolPolicies, type ToolId } from "./policy";

export { ResourceTemplate } from "@modelcontextprotocol/server";

export type ToolCallContext = { signal: AbortSignal };
export type ToolImplementation<Principal, Id extends ToolId> = {
  run(principal: Principal, input: ToolInput<Id>, context: ToolCallContext): Promise<CallToolResult>;
  authorize(principal: Principal, input: ToolInput<Id>): Promise<boolean>;
  annotations?: Omit<ToolAnnotations, "title" | "readOnlyHint">;
};

export type ToolBinding<Principal> = {
  readonly id: ToolId;
  register(server: McpServer, principal: Principal): void;
};
export type RegisterMcpResources<Principal> = (server: McpServer, principal: Principal, visibleTools: ReadonlySet<ToolId>) => void;

/** Bind one validated contract to an owning service and its exact target guard. */
export function bindTool<Principal, Id extends ToolId>(
  id: Id,
  implementation: ToolImplementation<Principal, Id>,
): ToolBinding<Principal> {
  return {
    id,
    register(server, principal) {
      const policy = toolPolicies[id];
      const schema = toolInputs[id];
      const standard = schema["~standard"];
      const inputSchema: StandardSchemaWithJSON = {
        "~standard": {
          ...standard,
          jsonSchema: {
            ...standard.jsonSchema,
            input: options => ({ ...standard.jsonSchema.input(options), type: "object" }),
          },
        },
      };
      server.registerTool(id, {
        title: policy.title,
        description: policy.description,
        inputSchema,
        annotations: { ...implementation.annotations, readOnlyHint: policy.access === "read" },
      }, async (input: unknown, context: ServerContext) => {
        const parsed = schema.safeParse(input);
        if (!parsed.success) {
          return { isError: true, content: [{ type: "text", text: "The tool arguments are invalid." }] };
        }
        // The catalogue indexes both the parser and handler with the same Id.
        const validated = parsed.data as ToolInput<Id>;
        try {
          if (!await implementation.authorize(principal, validated)) {
            return { isError: true, content: [{ type: "text", text: "This request is unavailable." }] };
          }
          return await implementation.run(principal, validated, { signal: context.mcpReq.signal });
        } catch {
          // Domain and database exceptions can contain sensitive inputs.
          // Public errors belong in the binding's explicitly shaped results.
          const message = policy.access === "change"
            ? "The outcome could not be confirmed. Check the operation status before retrying."
            : "This request is temporarily unavailable.";
          return { isError: true, content: [{ type: "text", text: message }] };
        }
      });
    },
  };
}

type AdmittedRequest<Principal> = { principal: Principal; visibleTools: ReadonlySet<ToolId>; authInfo: AuthInfo };

/**
 * The application verifies credentials and the connection resource before
 * calling this router. No credential is inferred from MCP metadata.
 */
export function createAuthorizedMcpRouter<Principal>(
  bindings: readonly ToolBinding<Principal>[], registerResources?: RegisterMcpResources<Principal>,
) {
  if (new Set(bindings.map(binding => binding.id)).size !== bindings.length) {
    throw new Error("Duplicate MCP tool binding.");
  }
  const admissions = new WeakMap<AuthInfo, AdmittedRequest<Principal>>();
  const handler = createMcpHandler(({ authInfo }) => {
    const admitted = authInfo && admissions.get(authInfo);
    if (!admitted) throw new Error("MCP request was not admitted.");
    const server = new McpServer({ name: "ossie", version: "0.1.0" });
    for (const binding of bindings) {
      if (admitted.visibleTools.has(binding.id)) binding.register(server, admitted.principal);
    }
    registerResources?.(server, admitted.principal, admitted.visibleTools);
    return server;
  }, { legacy: "stateless", maxRequestBodySize: 1024 * 1024 });

  return {
    async fetch(request: Request, admitted: AdmittedRequest<Principal>): Promise<Response> {
      if (admissions.has(admitted.authInfo)) throw new Error("MCP request is already in progress.");
      admissions.set(admitted.authInfo, admitted);
      try {
        return await handler.fetch(request, { authInfo: admitted.authInfo });
      } finally {
        admissions.delete(admitted.authInfo);
      }
    },
    close: handler.close,
  };
}
