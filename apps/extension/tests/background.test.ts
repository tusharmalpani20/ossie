import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";

const harness = fileURLToPath(
  new URL("./background-harness.ts", import.meta.url),
);
for (const [scenario, behavior] of [
  [
    "initialization",
    "trusted storage initialization failure stays closed across messages",
  ],
  [
    "sender",
    "only this extension popup can read broker state, without its credential",
  ],
  [
    "session",
    "revoked session clears identity despite storage failure and blocks later private reads",
  ],
  [
    "organization",
    "removed Organization clears both destination scopes despite storage failure",
  ],
  ["project", "removed Project clears only that scope despite storage failure"],
  ["discovery-html", "a reachable different application is incompatible"],
  ["discovery-404", "a missing discovery endpoint is incompatible rather than unreachable"],
  ["discovery-unreachable", "network failure stays distinct from protocol incompatibility"],
  ["appearance", "appearance refresh updates confirmed fonts without moving a paused capture destination"],
  ["shortcut", "capture state refreshes changed Chrome shortcuts and clears unavailable shortcut hints"],
] as const) {
  test(behavior, async () => {
    const child = Bun.spawn([process.execPath, harness, scenario], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const [output, errors, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    expect(errors).toBe("");
    expect(exitCode).toBe(0);
    expect(JSON.parse(output)).toEqual({ passed: true, scenario });
  });
}
