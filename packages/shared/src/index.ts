import { ulid } from "ulid";

export type OssieId = string;

/** IDs can be created before a captured item is persisted. */
export function createId(): OssieId {
  return ulid();
}
