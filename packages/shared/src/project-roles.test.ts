import { expect, test } from "bun:test";
import { canManageProjectContent, isProjectRole, projectRoleLabel } from "./project-roles";

test("effective roles distinguish inherited admin access from project administration", () => {
  for (const role of ["admin", "project_admin", "owner", "member"] as const) {
    expect(isProjectRole(role)).toBe(true);
    expect(canManageProjectContent(role)).toBe(role !== "member");
  }
  expect(projectRoleLabel("admin")).toBe("Organization Admin");
  expect(projectRoleLabel("project_admin")).toBe("Project Admin");
  for (const role of [null, "toString", "unknown", undefined]) {
    expect(isProjectRole(role)).toBe(false);
    expect(canManageProjectContent(role)).toBe(false);
  }
});
