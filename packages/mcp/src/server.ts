import { createMcpHandler, McpServer, type AuthInfo, type CallToolResult, type McpServerFactory, type ToolAnnotations, type ServerContext, type StandardSchemaWithJSON } from "@modelcontextprotocol/server";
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

type ObjectSchemaBranch = {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
};

function objectSchemaBranch(value: unknown): value is ObjectSchemaBranch {
  if (!value || typeof value !== "object") return false;
  const branch = value as Partial<ObjectSchemaBranch>;
  return branch.type === "object" && !!branch.properties && typeof branch.properties === "object";
}

/** Claude Code drops tools with root unions. Advertise their fields and keep strict union validation on calls. */
function advertisedToolSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const { anyOf, oneOf, ...root } = schema;
  const branches = anyOf ?? oneOf;
  if (!Array.isArray(branches) || !branches.length || !branches.every(objectSchemaBranch)) {
    return { ...schema, type: "object" };
  }
  const fieldSchemas = new Map<string, Map<string, unknown>>();
  for (const branch of branches) {
    for (const [field, value] of Object.entries(branch.properties)) {
      const choices = fieldSchemas.get(field) ?? new Map<string, unknown>();
      choices.set(JSON.stringify(value), value);
      fieldSchemas.set(field, choices);
    }
  }
  const required = (branches[0].required ?? []).filter(field => branches.every(branch => branch.required?.includes(field)));
  const properties = Object.fromEntries([...fieldSchemas].map(([field, choices]) => {
    const schemas = [...choices.values()];
    return [field, schemas.length === 1 ? schemas[0] : { anyOf: schemas }];
  }));
  return {
    ...root, type: "object", properties,
    ...(required.length && { required }),
    ...(branches.every(branch => branch.additionalProperties === false) && { additionalProperties: false }),
  };
}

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
            input: options => advertisedToolSchema(standard.jsonSchema.input(options)),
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
  const admissions = new WeakMap<AuthInfo, AdmittedRequest<Principal> & { legacyServer?: McpServer }>();
  const factory: McpServerFactory = ({ authInfo, era }) => {
    const admitted = authInfo && admissions.get(authInfo);
    if (!admitted) throw new Error("MCP request was not admitted.");
    const server = new McpServer({ name: "ossie", version: "0.1.0" }, { capabilities: { tools: { listChanged: true } } });
    if (era === "legacy") admitted.legacyServer = server;
    for (const binding of bindings) {
      if (admitted.visibleTools.has(binding.id)) binding.register(server, admitted.principal);
    }
    registerResources?.(server, admitted.principal, admitted.visibleTools);
    return server;
  };
  const maxRequestBodySize = 1024 * 1024;
  const handler = createMcpHandler(factory, { legacy: "stateless", maxRequestBodySize });

  async function fetchAdmitted(request: Request, admitted: AdmittedRequest<Principal>, target = handler) {
    if (admissions.has(admitted.authInfo)) throw new Error("MCP request is already in progress.");
    const context: AdmittedRequest<Principal> & { legacyServer?: McpServer } = { ...admitted };
    admissions.set(admitted.authInfo, context);
    try {
      const response = await target.fetch(request, { authInfo: admitted.authInfo });
      return { response, initialized: !!context.legacyServer?.server.getClientVersion() };
    } finally {
      admissions.delete(admitted.authInfo);
    }
  }

  return {
    async fetch(request: Request, admitted: AdmittedRequest<Principal>) {
      return (await fetchAdmitted(request, admitted)).response;
    },
    fetchWithInitialization: fetchAdmitted,
    async openToolListSubscription(request: Request, admitted: AdmittedRequest<Principal>) {
      // A dedicated SDK bus keeps this credential's events off other streams.
      const subscription = createMcpHandler(factory, { legacy: "reject", maxRequestBodySize, keepAliveMs: 4_000 });
      try {
        const { response } = await fetchAdmitted(request, admitted, subscription);
        return { response, notify: () => subscription.notify.toolsChanged(), close: subscription.close };
      } catch (error) {
        await subscription.close();
        throw error;
      }
    },
    close: handler.close,
  };
}
