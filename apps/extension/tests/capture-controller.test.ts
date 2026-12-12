import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
const harness = fileURLToPath(new URL("./capture-controller-harness.ts", import.meta.url));
const cases = {
  "shortcut-review": "the recording shortcut toggles a paused capture but never resumes review",
  "badge-review": "only the active badge can stop recording for review and cannot save",
  "badge-empty": "badge finish on an empty capture pauses without creating an unusable review",
  'section-navigation': 'fragment completion keeps the current document binding while reload proves a new one',
  'same-origin-navigation': 'navigation skips uncertain pixels, preserves confirmed steps and continues in the newly bound document',
  'navigation-superseded': 'rapid navigation and Pause retire stale bindings before recording can re-enable',
  'cross-origin-navigation': 'leaving the allowed origin pauses without collecting pixels on the new site',
  'click-while-saving': 'a click during upload leaves the earlier capture intact and does not pause recording',
  'browser-screenshot-rate-limit': 'a browser screenshot quota does not interrupt the workflow or create pending pixels',
  'continue-on-another-tab': 'explicit authorization can continue the exact clean session on another site or tab',
  'continue-on-tab-pause-race': 'Pause fences a new tab authorized while switching',
  'retake-choice-candidate': 'using Retake preserves reviewed position and edits, resets old image fields and rejects a repeated choice',
  'retake-choice-original': 'keeping original hides candidate and retains original review fields',
  'retake-lost-ack': 'Retake restart reconciles exact confirmed upload without another screenshot or upload',
  'retake-one-shot': 'Retake persists its original review, captures once and requires explicit candidate choice',
  'retake-resume': 'retake resumes only the paused operation from its own session',
  'retake-restart': 'Retake arm survives restart without restoring recording authority',
  'retake-cancel': 'cancelling a Retake arm preserves selected actions and submits no screenshot',
  'retake-cancel-race': 'Retake Cancel during fresh page binding cannot leave recording enabled',
  'review-metadata': 'confirmed review copies exact event time, original viewport and click without aliasing',
  'invalid-review-time': 'confirmed review rejects missing, malformed and noncanonical captured timestamps',
  pause: "Pause stops heartbeat immediately while upload is stalled",
  restart: "worker restart retains recovery but never restores numeric tab authority",
  quota: "quota failure preserves durable state and prevents screenshot submission",
  sender: "unbound content senders cannot capture pixels or submit actions",
  "lost-ack": "lost acknowledgement checks the exact operation without re-uploading confirmed pixels",
  "absent-replay": "authoritative absence is checked before replaying the identical pending operation",
  "pause-pixels": "Pause invalidates a screenshot in progress before persistence or upload",
  finish: "unknown Finish fences changed proposals and discarding until exact recovery succeeds",
  "save-removes-badge": "confirmed Finish removes the original badge after Review keeps it paused",
  "discard-removes-badge": "local discard removes the original badge when server discard is unavailable",
  "restart-discard-removes-badge": "discard after a worker restart requests badge cleanup without restoring capture authority",
  'finish-freeze-queued': 'Finish freezes nested reviewed marks before queued reads and preserves them on restart',
  'finish-freeze-write': 'Finish sends the durable reviewed marks despite caller edits during device persistence',
  "invalid-finish": "invalid review fields remain editable without persisting or sending Finish",
  "finish-409": "conflicting Finish returns to Review only after authoritative operation absence",
  "finish-422": "rejected Finish can be corrected explicitly without silently creating another operation",
  "finish-retry-rejected": "unknown Finish retry resolves a definite rejection back to editable Review",
  "finish-status-unavailable": "failed conflict reconciliation retains the immutable Finish recovery record",
};
for (const [scenario, name] of Object.entries(cases)) test(name, async () => {
  const child = Bun.spawn([process.execPath, harness, scenario], { stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  expect(stderr).toBe(""); expect(code).toBe(0); expect(JSON.parse(stdout)).toEqual({ passed: true, scenario });
});
