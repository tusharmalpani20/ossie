# Local manual testing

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
