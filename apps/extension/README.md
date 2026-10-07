# Ossie extension runtime

Implemented: one-instance verification and independent sign-in (slice 009), immediate server persistence (010), typed new-content Finish (011), and the bounded browser capture controller, local recovery and review controls (012). Discovery reports `capture: true` for the bounded new-Draft flow; actual native side-panel opening is verified; recents, existing-Draft insertion and collaborative editing remain later work.

## Run the real extension

From the repository root:

```sh
bun --cwd=apps/extension run build
```

Enable Developer mode in Chromium's extension settings and load `apps/extension/dist` as an unpacked extension. Use the installed popup. The Vite development page on port 5174 is a visual development surface; it does not exercise the installed background broker or browser permissions.

Enter an HTTPS instance origin, or explicit localhost/loopback HTTP for development. Pasted paths/query are removed with an explanation. Verification checks that exact origin and rejects redirects. Grant optional host access for that instance, then open its portal approval page, sign in there if needed, explicitly approve and paste the five-minute code into the extension. Portal sign-in remains independent. No Organization is required to approve; empty authorized destinations are valid.

Chromium host permission patterns cover a hostname across ports. Requests still use the saved exact origin and never automatically switch deployment. Sign out before connecting elsewhere; unresolved activation/sign-out checks stay bound to the original instance. Editing the label changes only the local display name.

## Credential and recovery boundary

The Manifest V3 background broker owns network requests, validates trusted extension UI senders and exposes only allowed actions and sanitized display state. It rejects arbitrary request URLs, omits cookies and uses fixed saved-origin routes. Local credential/proof storage is restricted to `TRUSTED_CONTEXTS`; initialization failure blocks broker actions. The capture collector is injected into the authorized main document after an `activeTab` grant. It receives no credentials or arbitrary network capability; `scripting`, `sidePanel` and capture commands support this bounded runtime without broad capture-site host permissions.

The extension generates independent random proof and candidate bearer credentials; approval URLs carry only their digests. The portal holds the one-time code in memory, never URL or durable storage. Reload cannot recover that raw code and requires checking/revoking the prior approval before replacement. Lost exchange acknowledgement checks the original candidate session before retry; revoked sessions cannot be recreated. Confirmed session/scope loss clears private display data even if a storage write fails. A successful later write persists that cleared state.

## Verification

```sh
bun test apps/extension/tests
bun --env-file=.env.local test apps/portal/server
bun run check
```

Slice 009 focused evidence: 11 extension tests / 43 Bun assertions, including subprocess-isolated mocked-Chrome initialization, sender rejection, discovery and storage-fault authority clearing; slice 009 server evidence was 81 real HTTP/PostgreSQL tests / 1,415 assertions. Mocked browser APIs verify broker contracts, not native permission UI.

Actual unpacked Chromium checks include lost portal approval-acknowledgement recovery, independent sign-in, sequential isolated localhost instances on ports 4000/4001, and Project pagination/search/keyboard navigation at 320 pixels. Localhost host access was granted through extension settings. Final rebuilt-extension checks also cover signed-out and signed-in worker reload with refreshed destination, local label editing, approval reload/revoke recovery, canceled-change focus return, real unreachable/incompatible responses, 320-pixel invalid-URL reflow and the inspected 380-pixel layout. The final accessibility check found zero violations/incomplete checks; `bun run check` and the focused extension run passed. Native host-prompt acceptance/denial and lost exchange-acknowledgement UI still need browser checks. The later slice 012 native grant evidence is recorded below. See [slice 009](../../plans/009-extension-connection.md) for design inspection and the portal approval composition deviation.

## Server capture boundary

[Slice 010](../../plans/010-immediate-capture-persistence.md) implements frozen Capture Sessions and immediate screenshot/action persistence, exact operation recovery, server Pause/Resume/Discard and 30-day cleanup. At this slice boundary, browser recording and local recovery were not yet implemented. Slice 011 adds server new-content Finish; slice 012 runtime evidence is recorded below. Discovery now reports capture available for the bounded slice 012 new-Draft flow.

Slice 010 server verification was 95 real tests / 1,932 assertions across eight files; strict server TypeScript and `bun run check` pass. A trusted installed extension-origin HTTP fixture in real Chromium saved a synthetic 800×600 PNG, checked the exact action and replayed it with the same identity. Portal Library/lifecycle checks verify real screenshot provenance and protection. This fixture verifies HTTP persistence, not actual tab capture or Draft finalization.

## Server Finish into a saved Draft

[Slice 011](../../plans/011-draft-bootstrap-and-capture-finish.md) adds Bearer-only Finish/status into a new typed Document or Demo, with reviewed selected/reordered actions, exact replay recovery, retained history and protected private assets. Actual portal libraries support blank creation and read-only inspection of saved Drafts. This server slice added no popup controls; slice 012 supplies bounded recording and new-Draft review controls. Existing-Draft insertion remains deferred.

Slice 011 verification: 111 real server tests / 2,241 assertions across nine files and seven shared Yjs tests / 64 assertions; strict server TypeScript and latest `bun run check` pass. Real Chromium 152 HTTP from the installed extension origin finished synthetic 800×600 one-Step Document and two-Screen Demo fixtures, checked exact status and replayed with the same Draft identities. Actual portal inspection shows originals and Demo Next/Complete configuration. This proves HTTP Finish, not toolbar capture or interactive playback. Discovery now reports `capture: true` for slice 012 new-Draft recording. Collaboration/editor/Publication paths remain later work.

## Bounded browser capture runtime

[Slice 012](../../plans/012-browser-capture-runtime.md) adds an isolated main-frame collector and background controller with frozen instance/origin, actor, Organization, Project, content kind and starting tab/window. Sender checks include extension ID, frame zero, document ID and a random binding nonce. Generic instructions and sanitized source metadata exclude structured DOM text, typed values, cookies and headers. The pre-Start warning explains that screenshots can still contain sensitive pixels and upload immediately.

Pause invalidates recording synchronously, independently of stalled uploads. Pre/post screenshot checks reject changed tab/document, viewport/scroll and recording epoch. One immutable unconfirmed PNG is persisted before submission, limited to 6 MiB decoded and a 9 MiB total recovery record; confirmed pixels are removed locally. Worker restart is paused and does not restore recording authority from stored numeric tab IDs. Check uses the original actor/instance and exact operation before replaying the same bytes/UUID. Quota failure stops recording and preserves the last durable item.

Review selects/reorders confirmed actions, edits instructions and required alt text, and finishes only into a new same-kind Document or Demo. Unknown Finish retains its exact proposal and blocks replacement/discard until checked. A definite 409/422 returns to editable Review only after exact status confirms absence; a corrected proposal requires another explicit Finish. Annotation/redaction, retake, existing-Draft insertion, recents and interactive Demo playback remain deferred.

Current verification supplied by the coordinating run: 117 real server tests / 2,346 assertions, 36 extension tests / 149 Bun assertions, and `bun run check` passed. Actual native `activeTab` capture worked without a persistent 127.0.0.1 capture-site host grant. Real screenshots produced a two-Step Document and one-Screen Demo with 1920×1080 intrinsic dimensions. Lost action acknowledgement followed by worker restart recovered via exact GET with zero reuploads; lost Finish acknowledgement followed by worker restart recovered the exact saved receipt. In-page Pause left the action count unchanged after another click; explicit Resume worked and navigation interrupted recording. Actual native side-panel opening, configured Pause/Resume shortcut and new-Draft flow are verified; discovery reports capture available. Existing cached false connections need sign-out and re-verification.


### Existing Draft capture admission — slice088

The checked existing Document/Demo destination controls, protected worker and Bearer Start/Finish routes are now connected. Finish uses a freshly checked original gap, persists one exact proposal before submission and resolves uncertain outcomes through exact GET without automatic reposting. The complete collaboration service serializes Start/Finish with status checks before streamed bodies; existing capture requires that service. Legacy new capture remains compatible. Real HTTP/PostgreSQL/socket tests, extension tests, workspace checks and desktop/narrow component browser checks pass. Installed extension recording-to-existing-Finish acceptance remains pending; see [plan088](../../plans/088-existing-draft-capture.md) for evidence and limits. Earlier new-only descriptions record historical checkpoints.
