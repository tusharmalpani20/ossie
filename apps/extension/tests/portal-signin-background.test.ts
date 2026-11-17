import { expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';

const harness = fileURLToPath(new URL('./portal-signin-background-harness.ts', import.meta.url));
const scenarios = [
  'valid', 'wrong-tab', 'wrong-origin', 'opaque-origin', 'wrong-runtime', 'wrong-frame', 'wrong-proof', 'arguments',
  'generic-page-actions', 'superseded-tab', 'cancelled', 'browser-restart', 'worker-restart',
  'retry-on-complete', 'unrelated-tab-updates',
  'approval-navigated-during-return', 'return-target-is-approval', 'source-closed', 'source-query-failed', 'approval-navigated', 'source-navigated', 'source-focus-failed', 'window-focus-failed', 'approval-close-failed',
  'duplicate', 'uncertain-recovery', 'unapproved', 'revoked', 'expired', 'removed-tab', 'manual-fallback',
] as const;

for (const scenario of scenarios) {
  test(`automatic portal sign-in actual worker ${scenario}`, async () => {
    const child = Bun.spawn([process.execPath, harness, scenario], { stdout: 'pipe', stderr: 'pipe' });
    const [out, err, exit] = await Promise.all([
      new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
    ]);
    expect(err).toBe('');
    expect(exit).toBe(0);
    expect(JSON.parse(out)).toEqual({ passed: true, scenario });
  });
}
