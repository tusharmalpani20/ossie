import { expect, test } from "bun:test";
import { formatCount } from "./format-count";

test.each([
  [0, "Step", "0 Steps"], [1, "Step", "1 Step"], [2, "Step", "2 Steps"],
  [0, "Screen", "0 Screens"], [1, "Screen", "1 Screen"], [3, "Screen", "3 Screens"],
  [0, "Section", "0 Sections"], [1, "Section", "1 Section"], [2, "Section", "2 Sections"],
  [0, "block", "0 blocks"], [1, "block", "1 block"], [2, "block", "2 blocks"],
  [0, "image", "0 images"], [1, "image", "1 image"], [2, "image", "2 images"],
  [0, "Chapter", "0 Chapters"], [1, "Chapter", "1 Chapter"], [2, "Chapter", "2 Chapters"],
  [0, "Overlay", "0 Overlays"], [1, "Overlay", "1 Overlay"], [2, "Overlay", "2 Overlays"],
  [0, "protected original image", "0 protected original images"],
  [1, "protected original image", "1 protected original image"],
  [2, "protected original image", "2 protected original images"],
] as const)("formats %s %s", (count, label, expected) => {
  expect(formatCount(count, label)).toBe(expected);
});
