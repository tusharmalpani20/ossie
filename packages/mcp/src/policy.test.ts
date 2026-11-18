import { expect, test } from "bun:test";
import { defaultConnectionPolicy, narrowConnectionPolicy, permitsProjectCreation, permitsProjectTool, toolIds } from "./policy";

const project = { organizationId: "org-a", projectId: "project-a", canManage: true };

test("default policy keeps Project creation unselected and includes accessible future Projects", () => {
  const policy = defaultConnectionPolicy("org-a");
  expect(policy.tools).toEqual(toolIds.filter(id => id !== "create_project" && id !== "redact_screenshot"));
  expect(permitsProjectTool(policy, "publish_content", { ...project, projectId: "future" })).toBe(true);
  expect(permitsProjectTool(policy, "publish_content", { ...project, organizationId: "org-b" })).toBe(false);
  expect(permitsProjectTool(policy, "publish_content", null)).toBe(false);
});

test("screenshot upload requires its own capability and a Project the user can access", () => {
  const policy = defaultConnectionPolicy("org-a");
  expect(permitsProjectTool(policy, "upload_screenshot", { ...project, canManage: false })).toBe(true);
  expect(permitsProjectTool({ ...policy, capabilities: policy.capabilities.filter(id => id !== "screenshots:upload") },
    "upload_screenshot", project)).toBe(false);
  expect(permitsProjectTool({ ...policy, projects: { mode: "selected", projectIds: ["other"] } },
    "upload_screenshot", project)).toBe(false);
});

test("Project creation requires tool, data permission and an all-Project scope", () => {
  const policy = defaultConnectionPolicy("org-a");
  const withTool = { ...policy, tools: [...policy.tools, "create_project" as const] };
  const withAccess = { ...withTool, capabilities: [...policy.capabilities, "projects:write" as const] };
  expect(permitsProjectCreation(policy)).toBe(false);
  expect(permitsProjectCreation(withTool)).toBe(false);
  expect(permitsProjectCreation(withAccess)).toBe(true);
  expect(permitsProjectCreation({ ...withAccess, projects: { mode: "selected", projectIds: [project.projectId] } })).toBe(false);
  expect(permitsProjectTool(withAccess, "create_project", project)).toBe(false);
});

test("role promotion can unlock a selected action without widening a credential", () => {
  const policy = defaultConnectionPolicy("org-a");
  expect(permitsProjectTool(policy, "publish_content", { ...project, canManage: false })).toBe(false);
  expect(permitsProjectTool(policy, "publish_content", project)).toBe(true);
});

test("re-adding a tool, Project or source does not undo a credential restriction", () => {
  const initial = defaultConnectionPolicy("org-a");
  const configured = {
    ...initial,
    projects: { mode: "selected" as const, projectIds: [project.projectId] },
    tools: initial.tools.filter(id => id !== "publish_content"),
    capabilities: initial.capabilities.filter(id => id !== "draft:read"),
  };
  const restricted = narrowConnectionPolicy(initial, configured);
  const remaining = narrowConnectionPolicy(restricted, initial);
  expect(permitsProjectTool(remaining, "publish_content", project)).toBe(false);
  expect(permitsProjectTool(remaining, "fetch", project, ["draft:read"])).toBe(false);
  expect(permitsProjectTool(remaining, "fetch", project, ["content:read"])).toBe(true);
  expect(permitsProjectTool(remaining, "fetch", { ...project, projectId: "project-b" })).toBe(false);
});
