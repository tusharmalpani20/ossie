# Clean local E2E testing

## Prepared instance

Open **http://127.0.0.1:4000/**. This serves the freshly built Portal, API and
collaboration from one origin. Use this same exact origin in the extension.
The clean database is `ossie_e2e_20261010_a33f3e42`; it has73 migrations and starts
with zero Users, Organizations, Projects, Contents and Capture Sessions. Media
is separate under ignored `storage/e2e/ossie_e2e_20261010_a33f3e42/media`.
Existing `ossie_rebuild` data/media are preserved.

Private configuration is ignored `.env.e2e.local` (0600); do not share or commit
it. This is local HTTP development testing, not production TLS acceptance.
The first account is deliberately left for your signup test.

The prepared server's current identity is recorded in ignored
`storage/e2e/ossie_e2e_20261010_a33f3e42/runtime.json`. To stop this exact owned
server from your terminal, run from the repository:

```sh
bun storage/e2e/ossie_e2e_20261010_a33f3e42/stop.ts
```

After it stops, start your own foreground terminal with:

```sh
bun --env-file=.env.e2e.local run start
```

Use Ctrl+C to stop your foreground server. This reopens the same test data;
it does not reset it. Use `.env.e2e.local` explicitly, not `.env.local` or plain
`bun run dev`, which target the earlier configuration. Do not delete/reset the
existing database or media. Ask for another isolated instance if you want to
repeat first-run from empty after this pass.

Stop the built server before rebuilding, then restart it. Bun's directory asset
routes retain the inventory from startup; a new build changes hashed filenames.
Rebuilding while it runs can leave the new page requesting assets absent from
that old inventory, producing a blank page. Restart loads the current inventory.

## Browser and accounts

Use a fresh Chrome profile and a second profile/session for collaborators.
Enable Developer mode at `chrome://extensions`, load unpacked
`/home/tm/Desktop/software/ossie/apps/extension/dist`, and use the installed
toolbar popup. The extension bundle has been rebuilt. A web preview of the
popup does not test native Chrome permissions or its background worker.

Create synthetic users A, B and C with your own test passwords. A creates
Organization Alpha and Project One, becoming its Admin/Owner. B joins Alpha as
an Organization Member and Project Member. C creates Organization Beta and has
no access to Alpha. Keep B a Member so its restrictions are actually exercised.
Use synthetic screenshots and test websites; screenshot pixels upload
immediately and may include visible form text.

For every row record Pass/Fail, the account/browser used, and any reproduction
steps. Verify saved work after reload/reopen, not just the immediate preview.

## Test sequence and expected results

| Check | Actions | Expected result |
| --- | --- | --- |
| 1. Entry | First signup, create Alpha, sign out/in; try invalid email, mismatched passwords and duplicate signup. | Clear field errors; valid login reaches the correct Organization. Reload keeps an authorized session. |
| 2. Invitations/roles | A copies an invitation for B; B accepts. Add B to One. Retry an already accepted/revoked invitation. Try removing the last Admin/Owner. | Acceptance is explicit and single-use; existing membership is not silently elevated. Last Admin/Owner protection holds. |
| 3. Isolation | C opens copied private Project, Draft and media URLs from Alpha. B tries Publish, Link management, whole-Draft restore, content deletion and media deletion. | No private Alpha data leaks to C. B can edit/upload/read history and analytics, but management actions are denied. Public Links are tested separately. |
| 4. Projects/collections | Create One and Two, search/filter, rename, open empty collections, add/remove membership, transfer ownership on a disposable Project. | Correct tenant/Project results, useful true/filtered empty states, explicit ownership change and permission refresh. |
| 5. Media | Upload PNG/JPEG/WebP/GIF, try a non-image and an image over25MiB, retry a duplicate. Attach an image and attempt removal. | Correct type/dimensions/thumbnail and Project provenance; invalid files rejected. Referenced originals stay protected; foreign Project URLs remain denied. |
| 6. Document | Add the available block kinds and Sections; edit rich prose/title; reorder, duplicate/delete a block; delete a populated Section; Undo/Redo; reopen. | Content and stable ordering persist; whole populated Section and blocks are recoverable through Undo/history. Step numbers follow visible order. |
| 7. Screenshot editing | Attach/replace an image, set alt text or Decorative, annotate/Crop/Blur, apply True Redaction, Undo/Redo and Preview. | Changes persist; visual Blur differs from redaction. Redaction creates a derivative, while authorized original/history remain retained; no claim of global erasure. |
| 8. Demo | Add/reorder Chapters/Screens and Overlay kinds; edit welcome/finish and navigation; Save/Clear Crop; exclude a Guide point; Preview. | Geometry stays source-relative. Outside Guide point must be corrected before Publish. Playback/navigation/Finish work; no timed automatic advance. |
| 9. Collaboration/history | A and B open the same Document and Demo, edit different fields, use own Undo; inspect History. As A, review and restore an earlier whole Draft. | Peer changes appear live; own Undo preserves peer edits or reports an explicit guard conflict. History identifies changes; whole restore retires stale editor state. |
| 10. Extension connection | Verify exact4000 origin, accept/deny native host access, approve separate extension sign-in in Portal and complete the code exchange. Sign out/reconnect. | Denial/restricted pages have useful states; successful approval selects the right Organization/Project. Portal and extension sign-in are independent. |
| 11. New workflow capture | On synthetic content, capture several clicks, Pause, click while paused, Resume, navigate, review/reorder and Finish into a new Document and a new Demo. | Confirmed count rises while recording, not while paused. Navigation interrupts safely. Review/Finish creates one same-kind Draft with saved screenshots. |
| 12. Existing Draft capture | Start from a chosen Document insertion gap and Demo Add Screen; capture and Finish. Test a middle Demo insertion and one at the end; Undo the batch. | Exactly one insertion at the reviewed gap; middle Demo continues to the next existing Screen, end uses Finish. Batch Undo is one guarded author action. |
| 13. One screenshot into a Step | From an empty Document Step use Capture; choose the intended tab, take one screenshot, return and Attach. Repeat with Cancel after confirmation. | Existing Step receives one image, with no extra Steps/workflow recording. Explicit Cancel keeps the confirmed Library asset without attaching to the Draft. |
| 14. Native recovery—critical | Close/reopen the popup during a workflow; stop/restart its worker via Chrome extension tools; fully quit/reopen Chrome during a capture. Where you can reproduce a pending action or uncertain Finish/Attach, use Check before Retry. | Recording returns paused and needs explicit authority/resume. Confirmed actions are not duplicated; pending recovery remains tied to original actor/instance/target. Check resolves uncertainty before another submission. Record if no uncertain state was actually exercised. |
| 15. Private Preview/Publish | Preview both kinds; leave a required field/Guide invalid, then fix it and Publish. Edit the Draft after creating a Publication. | Validation points to corrections. The existing Publication remains the earlier immutable snapshot; later Draft edits require a new Publication. |
| 16. Links/Embed | Create direct public Links, test their slugs, expiry and revocation. Open logged out and embed in a simple test page using copied code; exercise reader Scroll/Slides and Demo Finish. | Active public content/media works without private login; Embed follows the same rules. Revoked/expired access becomes generically unavailable. Link target is not repointed by Draft edits. |
| 17. Exports | Export Document PDF, HTML ZIP and Markdown ZIP from reviewed Draft/Publication. Extract/open `index.html` and `guide.md`; inspect images, prose and annotations. Cancel preparation once and retry. | Complete readable files with packaged media/fonts where applicable; cancel/retry works. Draft/source/media/Publication are unchanged. Demo video export is excluded. |
| 18. Analytics | Use public readers to create views, progress and completion, then open Project/content/per-Link analytics as A and B. | Metrics match the chosen Link/content cohort; Demo completion follows Finish. Revoked Link history remains inspectable; no visitor profiles or typed values appear. Counts may update asynchronously. |
| 19. Appearance/accessibility | Try six internal and publication presets independently, Preview/Cancel/Save. Check current active Links. Use Tab/Shift+Tab, Escape and keyboard actions; Portal390×844, extension320×568, and200% zoom. | Cancel does not save. Publication theme restyles active Links without republishing; internal theme remains independent. Focus/controls remain reachable and prose readable; no clipping blocks an action. |
| 20. Content/Project lifecycle | Delete and Restore disposable Document/Demo, then a disposable Project; revisit active, expired and revoked public Links. | Retained Draft/history/media return; previously active unexpired Links resume. Expired/revoked Links remain unavailable. B cannot perform Owner/Admin lifecycle actions. |
| 21. Offline/reload/sign-out | With synthetic edits, toggle your browser offline, reconnect, reload and sign out. Revoke B's access while its editor is open. | No false saved status; recovery/guard conflicts are explicit. Reopen confirms durable data. Sign-out/access loss clears private editor data; stale writes do not gain authority. |

Native permissions, existing-Draft capture, one-shot capture and full browser
restart are the important remaining installed-extension checks. Historical
workflow capture/worker recovery passes do not substitute for this current run.
For difficult recovery cases, record exactly what you interrupted and whether
the operation was pending, confirmed, or uncertain; a normal restart alone does
not prove lost-acknowledgement recovery.

PDF temporary-storage ENOSPC is **not** an ordinary manual step: do not fill the
host disk, change `/tmp` permissions, or disable Chromium's sandbox. Normal PDF
export is implemented and tested; its isolated temporary-full fault test remains
unverified after a kernel namespace failure. GitHub push is a separate pending
delivery approval, not a UI check.

Report issues with: **check number → account/role → viewport → exact actions →
expected → actual → reproducibility → screenshot/error text**. Keep passwords,
approval codes and private database connection strings out of the report.

## Setup verification

`bun install --frozen-lockfile` passed with no dependency changes; `bun run check`
passed all four typechecks and both builds (existing large-chunk advisory only).
The clean dedicated role has no superuser/create-role/create-database privileges.
Config is0600 and setup/media roots0700. API health/ready, built Portal and
well-known discovery returned200. Anonymous signup entry was visually inspected
at1280×900 and390×844 without submitting accounts. QA browser was closed;
only the requested test server remains live. This setup leaves manual actions
above to you and does not claim their E2E outcomes have already passed.
