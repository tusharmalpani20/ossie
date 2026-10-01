# Ossie extension runtime

Implemented in slice 009: one-instance verification, independent sign-in through an explicitly approved portal code, authorized Organization/Project selection, local label editing and independent sign-out. Discovery reports capture unavailable. Browser recording, Pause/recovery, side-panel recents and Finish review UI remain later work. The server supports immediate persistence and new-content Finish.

## Run the real extension

From the repository root:

```sh
bun --cwd apps/extension run build
```

Enable Developer mode in Chromium's extension settings and load `apps/extension/dist` as an unpacked extension. Use the installed popup. The Vite development page on port 5174 is a visual development surface; it does not exercise the installed background broker or browser permissions.

Enter an HTTPS instance origin, or explicit localhost/loopback HTTP for development. Pasted paths/query are removed with an explanation. Verification checks that exact origin and rejects redirects. Grant optional host access for that instance, then open its portal approval page, sign in there if needed, explicitly approve and paste the five-minute code into the extension. Portal sign-in remains independent. No Organization is required to approve; empty authorized destinations are valid.

Chromium host permission patterns cover a hostname across ports. Requests still use the saved exact origin and never automatically switch deployment. Sign out before connecting elsewhere; unresolved activation/sign-out checks stay bound to the original instance. Editing the label changes only the local display name.

## Credential and recovery boundary

The Manifest V3 background broker owns network requests, validates the exact popup sender and exposes only allowed actions and sanitized display state. It rejects arbitrary request URLs, omits cookies and uses fixed saved-origin routes. Local credential/proof storage is restricted to `TRUSTED_CONTEXTS`; initialization failure blocks broker actions. No content scripts or tab-capture permissions ship in this slice.

The extension generates independent random proof and candidate bearer credentials; approval URLs carry only their digests. The portal holds the one-time code in memory, never URL or durable storage. Reload cannot recover that raw code and requires checking/revoking the prior approval before replacement. Lost exchange acknowledgement checks the original candidate session before retry; revoked sessions cannot be recreated. Confirmed session/scope loss clears private display data even if a storage write fails. A successful later write persists that cleared state.

## Verification

```sh
bun test apps/extension/tests
bun --env-file=.env.local test apps/portal/server
bun run check
```

Current focused evidence: 11 extension tests / 43 Bun assertions, including subprocess-isolated mocked-Chrome initialization, sender rejection, discovery and storage-fault authority clearing; slice 009 server evidence was 81 real HTTP/PostgreSQL tests / 1,415 assertions. Mocked browser APIs verify broker contracts, not native permission UI.

Actual unpacked Chromium checks include lost portal approval-acknowledgement recovery, independent sign-in, sequential isolated localhost instances on ports 4000/4001, and Project pagination/search/keyboard navigation at 320 pixels. Localhost host access was granted through extension settings. Final rebuilt-extension checks also cover signed-out and signed-in worker reload with refreshed destination, local label editing, approval reload/revoke recovery, canceled-change focus return, real unreachable/incompatible responses, 320-pixel invalid-URL reflow and the inspected 380-pixel layout. The final accessibility check found zero violations/incomplete checks; `bun run check` and the focused extension run passed. Native host-prompt acceptance/denial and lost exchange-acknowledgement UI still need browser checks. Toolbar capture grants are later work. See [slice 009](../../plans/009-extension-connection.md) for design inspection and the portal approval composition deviation.

## Server capture boundary

[Slice 010](../../plans/010-immediate-capture-persistence.md) implements frozen Capture Sessions and immediate screenshot/action persistence, exact operation recovery, server Pause/Resume/Discard and 30-day cleanup. The popup still reports capture unavailable: browser recording, Pause UI, durable local pending-action recovery and Finish review UI are not implemented. Server new-content Finish is available in slice 011. No toolbar capture grant is claimed.

Slice 010 server verification was 95 real tests / 1,932 assertions across eight files; strict server TypeScript and `bun run check` pass. A trusted installed extension-origin HTTP fixture in real Chromium saved a synthetic 800×600 PNG, checked the exact action and replayed it with the same identity. Portal Library/lifecycle checks verify real screenshot provenance and protection. This fixture verifies HTTP persistence, not actual tab capture or Draft finalization.

## Server Finish into a saved Draft

[Slice 011](../../plans/011-draft-bootstrap-and-capture-finish.md) adds Bearer-only Finish/status into a new typed Document or Demo, with reviewed selected/reordered actions, exact replay recovery, retained history and protected private assets. Actual portal libraries support blank creation and read-only inspection of saved Drafts. This adds no recording/Finish controls to the popup and no existing-Draft insertion.

Current verification: 111 real server tests / 2,241 assertions across nine files and seven shared Yjs tests / 64 assertions; strict server TypeScript and latest `bun run check` pass. Real Chromium 152 HTTP from the installed extension origin finished synthetic 800×600 one-Step Document and two-Screen Demo fixtures, checked exact status and replayed with the same Draft identities. Actual portal inspection shows originals and Demo Next/Complete configuration. This proves HTTP Finish, not toolbar capture or interactive playback. Discovery remains `capture: false`; recording, durable local capture recovery, Finish review UI and collaboration/editor/Publication paths remain later work.
