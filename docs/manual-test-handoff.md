# Local manual testing

## Document follow-up — 2026-11-06

Live localhost verification used the explicitly named disposable Document
“Document validation — disposable” in the existing Project. Original Documents
and Links were not edited. A generated sample PNG was uploaded through the real
file chooser, selected from the Project Library and attached to a new Step.
Mixed Markdown rendered headings, ordinary paragraphs, bold/italic and lists.
Highlight save, Undo and Redo succeeded. True Redaction created a separate
800×500 image with opaque black pixels; its saved reader and private Publication
showed the derivative. Shared framed-image clipping was checked in the editor.

Publishing saved a private snapshot, and Read published copy opened it. Actual
PDF, HTML ZIP and Markdown ZIP downloads succeeded; both ZIPs contained local
media and the authored checklist. Download Options no longer exposes separate
source-page links. History listed attachment, annotation Undo/Redo and redaction;
restoring the current historical version created a confirmed new history record.
Two same-account tabs synchronized a summary edit and displayed one account
badge; closing the peer removed its presence. The disposable Document, original
sample image and derivative remain available for review.

On the existing shared Document, Fixed width=0 followed by Responsive immediately
hid the fixed fields and enabled Copy embed code; the authenticated preview loaded
the published Document. Narrow390px layout kept the header Close, configuration,
preview actions and footer reachable. No existing Link was changed. The editor's
framed screenshot reports8px radius with overflow hidden; its bitmap and overlay
now share the same clipped edge. Workspace typecheck/build and focused regression
checks passed; existing Vite large-chunk warnings remain.

Focused isolated checks also cover reconnect guards, retained work, actor Undo,
peer-prose preservation, Restore recovery, Markdown selection and deduplicated
presence. These do not replace two separate authenticated users testing concurrent
same-field edits, structural conflicts, revocation and reconnection. Actual
screen-reader announcements and installed-extension browser-restart capture
remain unverified. No live server outage, permission removal, new public Link,
expiry or revoke was induced in this pass. Demos remain a separate follow-up.

Focused commands: `bun test` for `draft-reconnect`, `draft-peer-undo`,
`draft-session-history`, `draft-history-feedback`, `document-restore-recovery`,
`document-markdown-format`, `document-editor-people` and server
`collaboration-presence` passed41 tests/250 assertions. The isolated native
`OSSIE_BROWSER_ACCEPTANCE=1 bun test apps/portal/server/document-body-toolbar-mounted.test.ts`
passed5 tests/90 assertions. Responsive Embed regression passed1 mounted test/39
assertions at1280/390 widths; shared Embed contracts passed5 tests/67 assertions.
Export compatibility checks passed58 tests/350 assertions. No skips were reported
in the41-case unit or5-case Markdown browser runs. The native Undo fixture now
formats actual Markdown source instead of applying retired rich-text marks.

Slice191 starts the existing local development services with the preserved
private `.env.local` configuration. Open **http://127.0.0.1:5173/** and sign in
with your own account. API health/readiness on4000 and the Portal entry on5173
returned200. Extension development entry is5174/popup.html; it does not establish
installed Chrome permissions or background capture behavior.

The local `ossie_rebuild` database now has all73 migrations. Before applying only
the additive073 migration, a private database archive was retained and all94
existing public tables were snapshotted. After migration, their data and earlier
ledger records match exactly; the new receipt table is empty with both expected
indexes. All84 assets'168 original/thumbnail files match their prior byte hashes.
This is a preserved-data local handoff, separate from earlier isolated fixtures.

Use a disposable Project for destructive checks:

1. Create a Document, add/reorder blocks and Sections, annotate a screenshot,
   try Undo/Redo, reopen it, and inspect History. Test populated Section deletion.
2. Create a Demo, add Screens and Guides, Crop a Screen, correct a Guide outside
   the Crop, preview, and verify navigation and Finish.
3. Publish both, create Links, open a private browser and an Embed, then test
   revoke/expiry. Export a Document as PDF, packaged HTML and Markdown.
4. Change internal/publication appearance independently. Try narrow widths,
   keyboard navigation and200% zoom. Test two collaborators if convenient.
5. Delete/Restore disposable content and confirm retained Draft/history/media
   and applicable public Links resume.
6. Load/reload `apps/extension/dist` as an unpacked Chrome extension using the
   existing [runtime guide](../apps/extension/README.md). Test workflow capture,
   insertion into an existing Draft, and one screenshot into an empty Step.
   Explicitly test native grants, Pause, worker restart and browser-process
   restart. These current installed compositions still need acceptance; earlier
   native workflow/worker recovery evidence is separately recorded in012.

The anonymous Create account/Sign in entries were inspected at1280×900 and
390×844, without creating accounts or changing existing data. This handoff does
not repeat all earlier feature acceptance. Successful PDF export is verified;
the temporary-capacity failure test161 remains unverified after a kernel
namespace failure. Required GitHub delivery still awaits renewed exact
destination/payload approval after the recorded automatic-review refusal.

The owned live development command is `bun --env-file=.env.local run dev` in
this repository (Codex execution session73870). Stop that owned terminal with
Ctrl+C; restart with the same command. Do not start a second copy while its
4000/5173/5174 listeners remain active. Availability ends if the host/session is
stopped. Private archive/proof locations and live process identities are in
[slice191](../plans/191-local-manual-test-handoff.md); credentials are not in Git.
