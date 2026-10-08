import { expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
const harness = fileURLToPath(new URL('./step-screenshot-capture-background-harness.ts', import.meta.url));
for (const scenario of ['restart-recovery', 'scope-change', 'no-session', 'authority-transition']) {
  test(`actual trusted one-shot broker recovery ${scenario}`, async () => {
    const child = Bun.spawn([process.execPath, harness, scenario], { stdout: 'pipe', stderr: 'pipe' });
    const deadline = setTimeout(() => child.kill(), 5000);
    try {
      const [out, err, exit] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
      expect(err).toBe(''); expect(exit).toBe(0); expect(JSON.parse(out)).toEqual({ passed: true, scenario });
    } finally { clearTimeout(deadline); if (child.exitCode === null) { child.kill(); await child.exited; } }
  });
}
