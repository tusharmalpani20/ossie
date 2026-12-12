import { expect, test } from "bun:test";
import { matchesDemoRedaction } from "./demo-redaction";
import type { MediaAsset } from "./media-types";

test("Demo redaction accepts only same-size derivatives of the exact private original", () => {
  const source = { projectId: "project", id: "source", width: 1280, height: 720 };
  const copy = { ...source, id: "copy", sourceType: "derivative", sourceAssetId: "source", mimeType: "image/png" } as MediaAsset;
  expect(matchesDemoRedaction(source, copy)).toBe(true);
  expect(matchesDemoRedaction(source, { ...copy, mimeType: "image/webp" })).toBe(true);
  for (const change of [{ id: "source" }, { projectId: "other" }, { sourceAssetId: null },
    { sourceType: "capture" }, { width: 1279 }, { height: 719 }, { mimeType: "image/svg+xml" }]) {
    expect(matchesDemoRedaction(source, { ...copy, ...change })).toBe(false);
  }
});
