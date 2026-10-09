import { describe, expect, test } from "bun:test";
import { lstat, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { prepareFreshSourceInstallation } from "./fresh-source-installation-fixture";

const source = fileURLToPath(new URL("../../../", import.meta.url)).replace(/\/$/, "");
const enabled = Bun.env.OSSIE_FRESH_SOURCE_INSTALL_ACCEPTANCE === "1";
// Fresh install/build only. Cold application startup is a separate consumer of
// the same preparation helper, not a .test-module import or duplicate pipeline.
describe.skipIf(!enabled || process.platform !== "linux")("fresh source install on current Linux/Bun", () => {
  test("installs the locked graph into an empty copy and builds native media, fonts and notices", async () => {
    const evidence = await mkdtemp(join(tmpdir(), "ossie-fresh166-evidence-"));
    const root = await mkdtemp(join(tmpdir(), "ossie-fresh166-owned-"));
    let prepared: Awaited<ReturnType<typeof prepareFreshSourceInstallation>> | undefined;
    try {
      prepared = await prepareFreshSourceInstallation({ source, ownedRoot: root, evidence });
      await prepared.assertConserved();
    } finally {
      await rm(root, { recursive: true, force: true });
      const cleanup = await lstat(root).then(() => false, error => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return true;
        throw error;
      });
      await writeFile(join(evidence, "cleanup.json"), JSON.stringify({ root, cleanup,
        commands: prepared?.proof.commands ?? null, commandDiagnostics: "commands.json" }), { mode: 0o600 });
      expect(cleanup).toBe(true);
      console.log(JSON.stringify({ freshInstallEvidence: evidence, ownedRootRemoved: cleanup }));
    }
  }, 600_000);
});
