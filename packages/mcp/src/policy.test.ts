import { expect, test } from "bun:test";
import { defaultConnectionPolicy, narrowConnectionPolicy, permitsProjectTool, toolIds } from "./policy";

const project = { organizationId: "org-a", projectId: "project-a", canManage: true };

test("default policy selects exactly the current catalogue and includes accessible future Projects", () => {
  const policy = defaultConnectionPolicy("org-a");
  expect(policy.tools).toHaveLength(18);
  expect(new Set(policy.tools).size).toBe(18);
  expect(policy.tools).toEqual([...toolIds]);
  expect(permitsProjectTool(policy, "publish_content", { ...project, projectId: "future" })).toBe(true);
  expect(permitsProjectTool(policy, "publish_content", { ...project, organizationId: "org-b" })).toBe(false);
  expect(permitsProjectTool(policy, "publish_content", null)).toBe(false);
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
