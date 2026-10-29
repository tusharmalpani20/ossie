import { expect, test } from "bun:test";
import { mediaFilterDescription } from "./media-types";

test.each([
  ["", null, ""],
  ["settings", null, "Search “settings”"],
  ["", "Screenshots", "Filter: Screenshots"],
  ["settings", "Screenshots", "Search “settings” · Filter: Screenshots"],
  ["", "Unused", "Filter: Unused"],
  ["settings", "Images & GIFs", "Search “settings” · Filter: Images & GIFs"],
  ["review & confirm", null, "Search “review & confirm”"],
] as const)("describe query '%s' and filter '%s'", (query, filter, expected) => {
  expect(mediaFilterDescription(query, filter)).toBe(expected);
});
