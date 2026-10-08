import { expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
const harness = fileURLToPath(new URL('./capture-editor-background-harness.ts', import.meta.url));
for (const scenario of ['valid', 'demo', 'sender', 'arguments', 'unsupported', 'stale', 'late-credential', 'signout', 'stalled-clear', 'setup-retry']) {
  test(`editor preparation actual worker ${scenario}`, async () => {
    const child = Bun.spawn([process.execPath, harness, scenario], { stdout: 'pipe', stderr: 'pipe' });
    const [out, err, exit] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    expect(err).toBe(''); expect(exit).toBe(0); expect(JSON.parse(out)).toEqual({ passed: true, scenario });
  });
}
