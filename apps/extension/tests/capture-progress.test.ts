import { expect, test } from "bun:test";
import { CaptureProgress } from "../src/capture-progress";

test("recording progress pauses, remembers three confirmations and resets between captures", () => {
  const progress = new CaptureProgress();
  progress.start("local");
  for (let i = 1; i <= 5; i++) progress.confirm("local", i, "Click " + i);
  progress.confirm("another", 6, "Invalid");
  progress.pause();
  const paused = progress.snapshot("local")!;
  expect(paused.latest.map(step => step.sequence)).toEqual([5, 4, 3]);
  expect(progress.snapshot("local")?.elapsedMs).toBe(paused.elapsedMs);
  expect(progress.snapshot("another")).toBeUndefined();
  progress.start("local");
  expect(progress.snapshot("local")?.elapsedMs).toBeGreaterThanOrEqual(paused.elapsedMs);
  progress.start("another");
  expect(progress.snapshot("another")?.latest).toEqual([]);
  expect(progress.snapshot("local")).toBeUndefined();
  progress.clear();
  expect(progress.snapshot("another")).toBeUndefined();
});
