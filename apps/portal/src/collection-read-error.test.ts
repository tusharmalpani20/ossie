import { expect, test } from "bun:test";
import { ApiError } from "./api";
import { collectionReadError, unconfirmedCollectionRead } from "./collection-read-error";
import { invitationUnknown } from "./invitation-types";
import { mediaUnknown } from "./media-types";
import { contentUnknown } from "./content-types";

for (const collection of ["invitations", "Project media", "Demo history"] as const) {
  test(`${collection} names unconfirmed read failures without mutation uncertainty`, () => {
    for (const failure of [new ApiError("The server response could not be confirmed."), new ApiError("Service unavailable", 503),
      new TypeError("Failed to fetch"), new SyntaxError("Invalid JSON"), null]) {
      expect(collectionReadError(failure, collection)).toBe(`Couldn't load ${collection}. Try again.`);
      expect(unconfirmedCollectionRead(failure)).toBe(true);
    }
  });
}

test("known HTTP4xx retains authority, validation and rate-limit explanations", () => {
  for (const status of [400, 401, 403, 404, 409, 410, 422, 429]) {
    const failure = new ApiError(`Specific response ${status}`, status);
    expect(unconfirmedCollectionRead(failure)).toBe(false);
    for (const collection of ["invitations", "Project media", "Demo history"] as const)
      expect(collectionReadError(failure, collection)).toBe(failure.message);
  }
});

test("read wording does not change existing unknown-write classification", () => {
  for (const classify of [invitationUnknown, mediaUnknown, contentUnknown]) {
    expect(classify(new ApiError("Response lost"))).toBe(true);
    expect(classify(new ApiError("Response lost", 503))).toBe(true);
    expect(classify(new ApiError("No access", 403))).toBe(false);
    expect(classify(new ApiError("Conflict", 409))).toBe(false);
  }
});
