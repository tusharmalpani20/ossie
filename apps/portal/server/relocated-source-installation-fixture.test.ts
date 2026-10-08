import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { chmod, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rm, stat, symlink, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { copyRelocatedSourceInstallation, RELOCATED_DEPENDENCY_DIRECTORIES, RELOCATED_SOURCE_DIRECTORIES, RELOCATED_SOURCE_FILES } from "./relocated-source-installation-fixture";

async function fixture(run: (source: string, destination: string, root: string) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), "ossie-relocated-copy-158-"));
  const source = join(root, "source"), destination = join(root, "relocated");
  try {
    await mkdir(source, { mode: 0o700 }); await mkdir(destination, { mode: 0o700 });
    for (const path of RELOCATED_SOURCE_FILES) {
      await mkdir(dirname(join(source, path)), { recursive: true });
      await writeFile(join(source, path), `synthetic ${path}\n`);
    }
    for (const path of [...RELOCATED_SOURCE_DIRECTORIES, ...RELOCATED_DEPENDENCY_DIRECTORIES])
      await mkdir(join(source, path), { recursive: true });
    await writeFile(join(source, "apps/portal/dist/.vite/manifest.json"), '{"index.html":{"file":"assets/app.js"}}');
    await writeFile(join(source, "apps/portal/server/migrations/001-initial.sql"), "SELECT 1;\n");
    await run(source, destination, root);
  } finally { await rm(root, { recursive: true, force: true }); }
}

describe("test-owned relocated source snapshot", () => {
  test("copies exact binary bytes, hidden manifest and migrations; excludes private and unlisted roots", async () => fixture(async (source, destination) => {
    const binary = new Uint8Array([0, 255, 13, 10, 128]);
    await writeFile(join(source, "apps/portal/dist/image.bin"), binary);
    for (const path of [".env", ".env.local", "apps/portal/server/.env.production", "attachments/private.txt", ".git/config", "media/original.png"])
      { await mkdir(dirname(join(source, path)), { recursive: true }); await writeFile(join(source, path), "excluded"); }
    const before = await readFile(join(source, "apps/portal/dist/image.bin"));
    const receipt = await copyRelocatedSourceInstallation(source, destination);
    expect([...await readFile(join(destination, "apps/portal/dist/image.bin"))]).toEqual([...binary]);
    expect(receipt.files.find(file => file.path === "apps/portal/dist/image.bin")).toEqual({ path: "apps/portal/dist/image.bin", bytes: 5, sha256: createHash("sha256").update(binary).digest("hex") });
    expect(receipt.files.some(file => file.path === "apps/portal/dist/.vite/manifest.json")).toBe(true);
    expect(await readFile(join(destination, "apps/portal/server/migrations/001-initial.sql"), "utf8")).toBe("SELECT 1;\n");
    expect(receipt.files.some(file => /excluded|private|\.env\.production|\.git|media\//.test(file.path))).toBe(false);
    expect((await readdir(destination)).sort()).toEqual([".env.example", "README.md", "apps", "bun.lock", "docs", "node_modules", "ops", "package.json", "packages", "scripts"].sort());
    expect([...await readFile(join(source, "apps/portal/dist/image.bin"))]).toEqual([...before]);
    expect(receipt.files.map(file => file.path)).toEqual(receipt.files.map(file => file.path).sort());
  }));

  test("preserves dependency-store and workspace relative links with copied targets", async () => fixture(async (source, destination) => {
    await mkdir(join(source, "node_modules/.bun/example/node_modules/example"), { recursive: true });
    await writeFile(join(source, "node_modules/.bun/example/node_modules/example/index.js"), "export default 158;");
    await symlink(".bun/example/node_modules/example", join(source, "node_modules/example"));
    await mkdir(join(source, "apps/portal/node_modules/@ossie"));
    await symlink("../../../../packages/shared", join(source, "apps/portal/node_modules/@ossie/shared"));
    const receipt = await copyRelocatedSourceInstallation(source, destination);
    expect(await readlink(join(destination, "node_modules/example"))).toBe(".bun/example/node_modules/example");
    expect(await realpath(join(destination, "apps/portal/node_modules/@ossie/shared"))).toBe(join(destination, "packages/shared"));
    expect(await readFile(join(destination, "node_modules/example/index.js"), "utf8")).toBe("export default 158;");
    expect(receipt.links).toEqual([{ path: "apps/portal/node_modules/@ossie/shared", target: "../../../../packages/shared" }, { path: "node_modules/example", target: ".bun/example/node_modules/example" }]);
  }));

  test("preserves executable links through an internal directory alias", async () => fixture(async (source, destination) => {
    await mkdir(join(source, "node_modules/.bun/typescript/node_modules/typescript/bin"), { recursive: true });
    await mkdir(join(source, "node_modules/.bin"));
    await writeFile(join(source, "node_modules/.bun/typescript/node_modules/typescript/bin/tsc"), "#!/usr/bin/env bun\nsynthetic compiler");
    await symlink(".bun/typescript/node_modules/typescript", join(source, "node_modules/typescript"));
    await symlink("../typescript/bin/tsc", join(source, "node_modules/.bin/tsc"));
    const receipt = await copyRelocatedSourceInstallation(source, destination);
    expect(await readlink(join(destination, "node_modules/.bin/tsc"))).toBe("../typescript/bin/tsc");
    expect(await realpath(join(destination, "node_modules/.bin/tsc"))).toBe(join(destination, "node_modules/.bun/typescript/node_modules/typescript/bin/tsc"));
    expect(await readFile(join(destination, "node_modules/.bin/tsc"), "utf8")).toBe("#!/usr/bin/env bun\nsynthetic compiler");
    expect(receipt.links).toContainEqual({ path: "node_modules/.bin/tsc", target: "../typescript/bin/tsc" });
  }));

  test("refuses absolute and relative escapes before copying any source", async () => {
    for (const absolute of [false, true]) await fixture(async (source, destination, root) => {
      await writeFile(join(root, "outside.js"), "private");
      await symlink(absolute ? join(root, "outside.js") : "../../outside.js", join(source, "node_modules/escape"));
      await expect(copyRelocatedSourceInstallation(source, destination)).rejects.toThrow();
      expect(await readdir(destination)).toEqual([]);
    });
  });

  test("refuses internal links to excluded files and chained links to outside files", async () => {
    for (const excluded of [false, true]) await fixture(async (source, destination, root) => {
      await writeFile(join(source, ".env.local"), "private");
      await writeFile(join(root, "outside.js"), "private");
      if (!excluded) await symlink("../../outside.js", join(source, "node_modules/chain"));
      await symlink(excluded ? "../.env.local" : "chain", join(source, "node_modules/escape"));
      await expect(copyRelocatedSourceInstallation(source, destination)).rejects.toThrow();
      expect(await readdir(destination)).toEqual([]);
    });
  });

  test("refuses an alias route through an excluded directory even when its final target is selected", async () => fixture(async (source, destination) => {
    await mkdir(join(source, "node_modules/.bin"));
    await mkdir(join(source, "packages/shared/tests"));
    await writeFile(join(source, "packages/shared/src/runtime.ts"), "export const runtime = true;");
    await symlink("../src/runtime.ts", join(source, "packages/shared/tests/bridge"));
    await symlink("../packages/shared", join(source, "node_modules/workspace"));
    await symlink("../workspace/tests/bridge", join(source, "node_modules/.bin/escape"));
    await expect(copyRelocatedSourceInstallation(source, destination)).rejects.toThrow();
    expect(await readdir(destination)).toEqual([]);
  }));

  test("requires all declared resources and an empty owned destination", async () => {
    for (const path of ["bun.lock", "apps/portal/dist/.vite/manifest.json", "apps/portal/server/index.ts"]) await fixture(async (source, destination) => {
      await rm(join(source, path));
      await expect(copyRelocatedSourceInstallation(source, destination)).rejects.toThrow();
      expect(await readdir(destination)).toEqual([]);
    });
    await fixture(async (source, destination) => {
      await writeFile(join(destination, "keep.txt"), "unrelated");
      await expect(copyRelocatedSourceInstallation(source, destination)).rejects.toThrow();
      expect(await readFile(join(destination, "keep.txt"), "utf8")).toBe("unrelated");
    });
  });

  test("omits source tests/private fixtures without changing them, retaining runtime source", async () => fixture(async (source, destination) => {
    const excluded = ["packages/shared/src/capture-destination-choices.test.ts", "apps/portal/src/Editor.test.tsx", "apps/portal/server/http-test-fixture.ts", "apps/portal/server/tests/private.json", "apps/portal/src/evidence/result.json"];
    for (const path of excluded) {
      await mkdir(dirname(join(source, path)), { recursive: true });
      await writeFile(join(source, path), "unrelated working change");
    }
    await writeFile(join(source, "packages/shared/src/capture-destination-choices.ts"), "export const runtime = true;");
    const receipt = await copyRelocatedSourceInstallation(source, destination);
    expect(receipt.files.some(file => excluded.includes(file.path))).toBe(false);
    expect(await readFile(join(destination, "packages/shared/src/capture-destination-choices.ts"), "utf8")).toBe("export const runtime = true;");
    for (const path of excluded) expect(await readFile(join(source, path), "utf8")).toBe("unrelated working change");
  }));

  test("reports deterministic hashes and preserves executability in a private copy", async () => fixture(async (source, destination, root) => {
    const executable = "node_modules/native-tool";
    await writeFile(join(source, executable), "synthetic native tool"); await chmod(join(source, executable), 0o755);
    const first = await copyRelocatedSourceInstallation(source, destination);
    const secondDestination = join(root, "second"); await mkdir(secondDestination, { mode: 0o700 });
    const second = await copyRelocatedSourceInstallation(source, secondDestination);
    expect(second).toEqual(first);
    expect((await stat(join(destination, executable))).mode & 0o777).toBe(0o700);
    expect((await stat(join(destination, "package.json"))).mode & 0o777).toBe(0o600);
    expect((await stat(destination)).mode & 0o777).toBe(0o700);
  }));

  test("refuses an oversized file and a symlinked source ancestor without partial writes", async () => {
    await fixture(async (source, destination) => {
      const path = join(source, "node_modules/oversized"); await writeFile(path, "");
      await truncate(path, 128 * 1024 * 1024 + 1);
      await expect(copyRelocatedSourceInstallation(source, destination)).rejects.toThrow();
      expect(await readdir(destination)).toEqual([]);
    });
    await fixture(async (source, destination) => {
      await rm(join(source, "apps/portal/src"), { recursive: true });
      await symlink("public", join(source, "apps/portal/src"));
      await expect(copyRelocatedSourceInstallation(source, destination)).rejects.toThrow();
      expect(await readdir(destination)).toEqual([]);
    });
  });
});
