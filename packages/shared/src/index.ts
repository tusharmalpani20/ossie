import { ulid } from "ulid";
export * from "./draft-types";
export { buildBlankDraft, buildCaptureDraft, decodeDraft, DraftValidationError, DRAFT_MAX_ACTIONS, DRAFT_MAX_STATE_BYTES, DRAFT_MAX_CANONICAL_BYTES } from "./draft";

export type OssieId = string;

/** IDs can be created before a captured item is persisted. */
export function createId(): OssieId {
  return ulid();
}
