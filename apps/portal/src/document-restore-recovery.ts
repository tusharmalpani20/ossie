import { contentUUID } from "./content-types";
export type RestoreIdentity = {
  actorId: string;
  projectId: string;
  contentId: string;
  historyId: string;
  operationId: string;
  expectedGeneration: number;
  expectedRevision: number;
};
type Scope = Pick<RestoreIdentity, "actorId" | "projectId" | "contentId">;
const id = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const keys = [
  "actorId",
  "projectId",
  "contentId",
  "historyId",
  "operationId",
  "expectedGeneration",
  "expectedRevision",
];
export function restoreRecoveryKey(scope: Scope) {
  return `ossie:document-restore:${scope.actorId}:${scope.projectId}:${scope.contentId}`;
}
function valid(value: unknown, scope: Scope): value is RestoreIdentity {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    Object.keys(record).length === keys.length &&
    keys.every((key) => Object.hasOwn(record, key)) &&
    ["actorId", "projectId", "contentId", "historyId"].every(
      (key) => typeof record[key] === "string" && id.test(record[key]),
    ) &&
    typeof record.operationId === "string" &&
    contentUUID.test(record.operationId) &&
    ["expectedGeneration", "expectedRevision"].every(
      (key) => Number.isSafeInteger(record[key]) && Number(record[key]) > 0,
    ) &&
    record.actorId === scope.actorId &&
    record.projectId === scope.projectId &&
    record.contentId === scope.contentId
  );
}
export function readRestoreIdentity(
  storage: Storage,
  scope: Scope,
): RestoreIdentity | null {
  try {
    const key = restoreRecoveryKey(scope),
      raw = storage.getItem(key);
    if (!raw) return null;
    let value: unknown;
    try {
      value = raw.length <= 1024 ? JSON.parse(raw) : null;
    } catch {
      value = null;
    }
    if (valid(value, scope)) return value;
    storage.removeItem(key);
    return null;
  } catch {
    throw new Error(
      "Restore recovery storage is unavailable. Enable session storage before restoring.",
    );
  }
}
export function saveRestoreIdentity(
  storage: Storage,
  value: RestoreIdentity,
): void {
  try {
    if (!valid(value, value)) throw new Error();
    const key = restoreRecoveryKey(value),
      raw = JSON.stringify(value);
    storage.setItem(key, raw);
    if (storage.getItem(key) !== raw) throw new Error();
  } catch {
    throw new Error(
      "Restore recovery could not be saved. No restore was submitted.",
    );
  }
}
export function clearRestoreIdentity(storage: Storage, scope: Scope): void {
  try {
    storage.removeItem(restoreRecoveryKey(scope));
  } catch {}
}
