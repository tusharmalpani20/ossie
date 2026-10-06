import { expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { readinessResponse } from "./readiness-response";

test("readiness withholds ready when the portal shell cannot be served", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ossie-readiness-089-"));
  const index = join(directory, "index.html");
  try {
    for (const setup of [async () => {}, async () => writeFile(index, ""), async () => {
      await rm(index); await mkdir(index);
    }]) {
      await setup();
      const response = await readinessResponse(async () => {}, index);
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ status: "portal_build_unavailable" });
    }
    await rm(index, { recursive: true });
    await writeFile(index, "<!doctype html><title>Synthetic portal</title>");
    const ready = await readinessResponse(async () => {}, index);
    expect(ready.status).toBe(200);
    expect(await ready.json()).toEqual({ status: "ready" });
    // The check observes loss after startup rather than caching a ready fact.
    await rm(index);
    expect((await readinessResponse(async () => {}, index)).status).toBe(503);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("readiness preserves database failure priority and omits private failures", async () => {
  const index = "/synthetic-private-installation/missing-index.html";
  const missing = await readinessResponse(null, index);
  expect(missing.status).toBe(503);
  expect(await missing.json()).toEqual({ status: "missing_database_config" });
  const unavailable = await readinessResponse(async () => { throw new Error("synthetic-private-connection"); }, index);
  expect(unavailable.status).toBe(503);
  expect(await unavailable.json()).toEqual({ status: "database_unavailable" });
});
