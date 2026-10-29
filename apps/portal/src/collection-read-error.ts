import { ApiError } from "./api";

/** Read-only failures do not imply that a mutation may have completed. */
export function unconfirmedCollectionRead(failure: unknown) {
  return !(failure instanceof ApiError) || !failure.status || failure.status >= 500;
}

export function collectionReadError(failure: unknown, collection: "invitations" | "Project media" | "Demo history") {
  return unconfirmedCollectionRead(failure)
    ? `Couldn't load ${collection}. Try again.`
    : failure instanceof Error ? failure.message : "The request failed. Try again.";
}
