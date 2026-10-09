import { expect, test } from "bun:test";
import { dirname } from "node:path";
import { runFreshSourceProcess } from "./fresh-source-process";
const env = { PATH: `${dirname(process.execPath)}:/usr/bin:/bin` };
test.skipIf(process.platform !== "linux")("deadline retires a descendant holding stdout after its parent exits", async () => {
  const started = Date.now();
  const code = `Bun.spawn([process.execPath,'-e','setInterval(()=>{},1000)'],{stdout:'inherit',stderr:'inherit'});console.log('parent exits');process.exit(0);`;
  await expect(runFreshSourceProcess({ command: [process.execPath, "-e", code], cwd: "/tmp", env, deadlineMs: 300 })).rejects.toThrow("deadline exceeded");
  expect(Date.now() - started).toBeLessThan(4_000);
}, 5_000);
test.skipIf(process.platform !== "linux")("collects both pipes and a successful exit", async () => {
  const result = await runFreshSourceProcess({ command: [process.execPath, "-e", "console.log('out');console.error('err')"], cwd: "/tmp", env, deadlineMs: 2_000 });
  expect(result.exit).toBe(0); expect(result.stdout).toBe("out\n"); expect(result.stderr).toBe("err\n");
});
test.skipIf(process.platform !== "linux")("output bound retires a still-running child", async () => {
  await expect(runFreshSourceProcess({ command: [process.execPath, "-e", "console.log('x'.repeat(4096));setInterval(()=>{},1000)"], cwd: "/tmp", env, deadlineMs: 2_000, maxBytes: 1024 })).rejects.toThrow("byte bound exceeded");
});
