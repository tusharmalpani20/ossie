export const capabilities = [
  "connection:read", "content:read", "draft:read", "history:read", "images:read",
  "analytics:read", "links:read", "draft:write", "publication:write", "links:write",
  "exports:read", "media:reuse", "projects:write", "screenshots:upload", "media:library", "screenshots:redact",
] as const;
export type Capability = typeof capabilities[number];
export const capabilityLabels: Record<Capability, string> = {
  "connection:read": "Connection and Projects",
  "content:read": "Published content",
  "draft:read": "Saved Drafts",
  "history:read": "History",
  "images:read": "Rendered images",
  "analytics:read": "Analytics",
  "links:read": "Shared Links",
  "draft:write": "Draft changes",
  "publication:write": "Publishing",
  "links:write": "Shared Link changes",
  "exports:read": "Private exports",
  "media:reuse": "Reuse source images",
  "projects:write": "Project creation",
  "screenshots:upload": "Screenshot uploads",
  "media:library": "Project Media Library",
  "screenshots:redact": "True redaction",
};

type ToolPolicy = {
  title: string;
  description: string;
  access: "read" | "change" | "share";
  require: readonly Capability[];
  anySource?: readonly Capability[];
  managesProject?: true;
  organizationScope?: true;
};

export const toolPolicies = {
  list_project_media: { title: "Find Project media", description: "Browse approved Project media and get references for authoring.", access: "read", require: ["media:library"] },
  edit_draft_structure: { title: "Edit Draft structure", description: "Edit Draft details or insert, move, duplicate and remove ordered content.", access: "change", require: ["draft:write"] },
  edit_draft_screenshot: { title: "Edit Draft screenshot", description: "Attach or replace a screenshot, set its crop, or edit Document marks.", access: "change", require: ["draft:write"] },
  redact_screenshot: { title: "Redact screenshot", description: "Review and remove pixels from a new copy of a Document Step screenshot.", access: "change", require: ["draft:write", "screenshots:redact"] },
  get_connection_info: { title: "Connection info", description: "Read this connection’s identity and enabled capabilities.", access: "read", require: ["connection:read"] },
  list_projects: { title: "List projects", description: "List projects accessible through this connection.", access: "read", require: ["connection:read"] },
  create_project: { title: "Create project", description: "Create a Project in the connection’s Organization. Requires All projects.", access: "change", require: ["projects:write"], organizationScope: true },
  search: { title: "Search content", description: "Search authorized saved Drafts and Publications.", access: "read", require: [], anySource: ["content:read", "draft:read"] },
  fetch: { title: "Fetch content", description: "Read a saved Draft, Publication, or History source. Use one selector: a search result id, an exact source, or content_id with version. Set layout to true for geometry.", access: "read", require: [], anySource: ["content:read", "draft:read", "history:read"] },
  list_publications: { title: "List publications", description: "List immutable Publications for authorized content.", access: "read", require: ["content:read"] },
  list_links: { title: "List links", description: "List authorized Shared Links and their status.", access: "read", require: ["links:read"] },
  get_analytics: { title: "Read analytics", description: "Read existing project, content, or Link reports.", access: "read", require: ["analytics:read"] },
  create_draft: { title: "Create draft", description: "Create a Document with sections and blocks or a Demo with chapters and screens. Use image references for screenshots. Demo screenshots can include Guides, buttons, highlights, and text callouts.", access: "change", require: ["draft:write"] },
  upload_screenshot: { title: "Upload screenshot", description: "Save a single-frame PNG, JPEG, or WebP to the Project Media Library. Send up to 700 KiB as base64, or use transfer: binary to get an authenticated PUT URL for up to 8 MiB, subject to the deployment limit. Use the resulting image reference to create or edit a Draft.", access: "change", require: ["screenshots:upload"] },
  update_document_block: { title: "Edit document block", description: "Update supported prose and accessibility fields in a saved Draft block.", access: "change", require: ["draft:write"] },
  update_demo_screen: { title: "Edit demo screen", description: "Use the saved edit guard to edit a Screen or add, move, style, or remove Guides, buttons, highlights, and text callouts on a screenshot Screen.", access: "change", require: ["draft:write"] },
  validate_publication: { title: "Validate publication", description: "Check whether a saved Draft is ready to publish.", access: "read", require: ["draft:read"] },
  publish_content: { title: "Publish content", description: "Create an immutable Publication from an exact saved Draft.", access: "change", require: ["publication:write", "draft:read"], managesProject: true },
  create_link: { title: "Create public link", description: "Create a public Shared Link to an existing Publication.", access: "share", require: ["links:write"], managesProject: true },
  revoke_link: { title: "Revoke public link", description: "Stop public access through an existing Shared Link.", access: "share", require: ["links:write"], managesProject: true },
  get_operation_status: { title: "Check operation status", description: "Check an action this connection started. Supply the operation_id alone, the original proposal, or the operation_id with its exact target and proposal digest.", access: "read", require: [] },
  export_document: { title: "Export document", description: "Generate a private HTML, Markdown, or PDF download from an exact saved Document source. Provide pdf settings for PDF only. Exports can include original image bytes.", access: "change", require: ["exports:read"], anySource: ["content:read", "draft:read"] },
  get_history: { title: "Read history", description: "Read authorized History metadata or a selected snapshot.", access: "read", require: ["history:read"] },
  get_content_image: { title: "Read content image", description: "Render a bounded image preview from an authorized saved source.", access: "read", require: ["images:read"], anySource: ["content:read", "draft:read", "history:read"] },
} as const satisfies Record<string, ToolPolicy>;

export type ToolId = keyof typeof toolPolicies;
export const toolIds = Object.freeze(Object.keys(toolPolicies) as ToolId[]);

export type ProjectSelection =
  | { mode: "all" }
  | { mode: "selected"; projectIds: readonly string[] };

export type ConnectionPolicy = {
  organizationId: string;
  projects: ProjectSelection;
  tools: readonly ToolId[];
  capabilities: readonly Capability[];
};

export function defaultConnectionPolicy(organizationId: string): ConnectionPolicy {
  return { organizationId, projects: { mode: "all" }, tools: toolIds.filter(id => id !== "create_project" && id !== "redact_screenshot"),
    capabilities: capabilities.filter(scope => scope !== "projects:write" && scope !== "screenshots:redact") };
}

export function permitsProjectCreation(policy: ConnectionPolicy): boolean {
  return policy.projects.mode === "all" && policy.tools.includes("create_project") &&
    policy.capabilities.includes("projects:write");
}

function sameSelections(left: readonly string[], right: readonly string[]): boolean {
  const actual = new Set(left);
  const expected = new Set(right);
  return actual.size === expected.size && [...actual].every(id => expected.has(id));
}

export function sameConnectionPolicy(left: ConnectionPolicy, right: ConnectionPolicy): boolean {
  return left.organizationId === right.organizationId
    && sameSelections(left.tools, right.tools)
    && sameSelections(left.capabilities, right.capabilities)
    && (left.projects.mode === "all" ? right.projects.mode === "all"
      : right.projects.mode === "selected" && sameSelections(left.projects.projectIds, right.projects.projectIds));
}

function intersectProjects(left: ProjectSelection, right: ProjectSelection): ProjectSelection {
  if (left.mode === "all" && right.mode === "all") return { mode: "all" };
  if (left.mode === "all") return intersectProjects(right, left);
  const accepted = right.mode === "selected" ? new Set(right.projectIds) : null;
  return { mode: "selected", projectIds: [...new Set(left.projectIds)].filter(id => !accepted || accepted.has(id)) };
}

/** Apply each restriction to the credential's remaining approval before recording it. */
export function narrowConnectionPolicy(remaining: ConnectionPolicy, configured: ConnectionPolicy): ConnectionPolicy {
  if (remaining.organizationId !== configured.organizationId) {
    throw new Error("A connection cannot change its Organization.");
  }
  return {
    organizationId: remaining.organizationId,
    projects: intersectProjects(remaining.projects, configured.projects),
    tools: toolIds.filter(id => remaining.tools.includes(id) && configured.tools.includes(id)),
    capabilities: capabilities.filter(id => remaining.capabilities.includes(id) && configured.capabilities.includes(id)),
  };
}

export type CurrentProjectAuthority = {
  organizationId: string;
  projectId: string;
  canManage: boolean;
};

/** The caller supplies fresh Project authority. A missing Project membership never grants access. */
export function permitsProjectTool(
  policy: ConnectionPolicy,
  tool: ToolId,
  project: CurrentProjectAuthority | null,
  requiredSource: readonly Capability[] = [],
): boolean {
  if (!project || project.organizationId !== policy.organizationId) return false;
  if (policy.projects.mode === "selected" && !policy.projects.projectIds.includes(project.projectId)) return false;
  if (!Object.hasOwn(toolPolicies, tool) || !policy.tools.includes(tool)) return false;
  const rule: ToolPolicy = toolPolicies[tool];
  return !rule.organizationScope && (!rule.managesProject || project.canManage) &&
    rule.require.every(scope => policy.capabilities.includes(scope)) &&
    (!rule.anySource || rule.anySource.some(scope => policy.capabilities.includes(scope))) &&
    requiredSource.every(scope => policy.capabilities.includes(scope));
}
