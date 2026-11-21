import type { CaptureScope } from "./capture-types";
import type { ConnectionState } from "./extension-types";

type CaptureStartBinding = Pick<CaptureScope, "instanceId" | "origin" | "actorId" | "organizationId" | "projectId">;

/** The scope shown before Start. No credentials or mutable labels travel with it. */
export function captureStartBinding(connection: ConnectionState | null): CaptureStartBinding | null {
  const instance = connection?.instance, actor = connection?.user;
  const organization = connection?.organization, project = connection?.project;
  if (!instance?.capture || !actor || !organization || !project || project.organizationId !== organization.id) return null;
  return { instanceId: instance.id, origin: instance.origin, actorId: actor.id, organizationId: organization.id, projectId: project.id };
}

export function matchesCaptureStartBinding(displayed: unknown, current: CaptureStartBinding | null): boolean {
  if (!current || !displayed || typeof displayed !== "object" || Array.isArray(displayed)) return false;
  const identity = displayed as Record<string, unknown>;
  return Object.keys(identity).length === Object.keys(current).length &&
    Object.entries(current).every(([key, value]) => Object.hasOwn(identity, key) && identity[key] === value);
}
