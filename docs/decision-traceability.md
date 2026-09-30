# Decision traceability

Status: working audit for the new Ossie product. This is a design target, not shipped behavior. The source is the 56-answer questionnaire at /home/tm/Downloads/ossie-my-decisions.json, the accepted 2026-10-01 decision record, and the user's later clarifications. Each row is one questionnaire answer. The settled rule takes precedence over older proposals. Most Doop scope names remain affected frame families rather than verified IDs; the audit must replace each with reviewed IDs and rendered-content evidence at desktop and narrow sizes. Verified pairs are recorded below as they are completed.

| ID | Settled rule | Canonical specification | Affected Doop scope | Implementation consequence / audit note |
| --- | --- | --- | --- | --- |
| inv-existing | Invitation cannot change an existing member's role. | membership-flow.md, product-spec.md | Invite acceptance, member management | Show Already a member; Admin changes role separately. |
| inv-limit | No product cap on outstanding invitations initially. | membership-flow.md | Invitation list/create | No artificial limit UI. |
| org-log | Persist meaningful Organization mutations, without a general activity screen initially. | product-spec.md, architecture.md | Organization settings/member action results | Durable audit in same PostgreSQL transaction, not only an in-process event. |
| project-cap | No product cap on Projects per member. | product-spec.md | Project list/create | Do not show quota copy. |
| project-name | Name required, up to 120 characters, unique within Organization ignoring case. | product-spec.md, project-settings-flow.md | Project create and name validation | Validate in UI and database. |
| slugs | Organization slug unique per deployment; Project slug unique per Organization. | product-spec.md, distribution-spec.md | Organization create, Project create/settings, link preview | Slugs are readable routes, not authorization. |
| rename-public | Rename does not silently change slug, URLs, or immutable Publication titles. | project-settings-flow.md, distribution-spec.md | Project rename and public reader | Slug edit is separate; existing Publication stays fixed. |
| archive | Defer Project Archive; use 30-day Delete/Restore. | product-spec.md, project-settings-flow.md | Project settings/delete/restore | Remove or label archive proposals as future. |
| settings-conflict | Reject stale settings save and preserve proposed value for review. | project-settings-flow.md | Project settings stale result | Compare row revision atomically in SQL. |
| file-types | PNG, JPEG, WebP, GIF initially; no arbitrary file/SVG upload. | authoring-spec.md | Media upload picker and validation | Add audio type only with an actual audio feature. |
| file-limit | Per-file default 25 MB, deployment configurable. | authoring-spec.md, self-hosting-spec.md | Media upload too-large error | Server enforces one configured limit; no Organization plan tiers. |
| abandoned-capture | Resume unfinished server capture for 30 days, then clean only unreferenced assets. | authoring-spec.md, extension-spec.md | Interrupted capture/recovery | Protect referenced Draft, Publication, and restorable media. |
| ext-auth | Instance-bound browser sign-in and one-time code for extension session. | extension-spec.md | Extension sign-in | No copied portal cookie in content scripts. |
| ext-token | One connected instance at a time; extension-owned credential state. | extension-spec.md | Ready `2j4VeLxMZZ`/`65foU4nPyX`; change instance `jpXfGh29O-`/`RJSFqW9wJp`; historical switcher `aegEzWMK0b` | Four current 380×600 / 320×568 frames reopened and rendered. Reconnect after sign-out; never offer parallel connected instances. Add/verify frames still need a one-instance semantic pass. |
| discovery | Well-known endpoint returns instance identity, protocol major, capture capability. | extension-spec.md | Add/verify instance | Distinguish verified, incompatible, and unreachable. |
| local-recovery | Only unconfirmed actions remain in bounded extension durable storage. | extension-spec.md | Pending capture/restart recovery | Reconcile before retry with same operation identity. |
| capture-privacy | Pause before sensitive pages; review-time blur cannot undo upload. | extension-spec.md, authoring-spec.md | Recording `5QDxQpqgaP`/`xr6FktuDoY`; paused `XJ4OkStri3`/`QhRUo-_6Gc`; start warning pending review | Four 380×600 / 320×568 frames reopened and rendered with button/shortcut reminder and per-Step server confirmation. Start warning still needs screenshot review. No generic Skip. |
| ext-origin | Changed origin requires reconnect; no automatic cross-instance migration. | extension-spec.md, self-hosting-spec.md | Instance disconnected/new origin | Generate future URLs from configured base URL. |
| history-retention | Keep audit and restorable Draft states until Project purge. | document-history-flow.md, demo-authoring-spec.md | Document/Demo history | Preserve protected media for retained history. |
| restore-permission | Admin and Project Owner restore whole Draft; Member edits normally. | document-history-flow.md, product-spec.md | History restore/permission | Enforce server authorization. |
| edit-conflict | Live co-editing plus presence/cursors in Document and Demo. | authoring-spec.md, demo-authoring-spec.md, architecture.md | Editors, presence, disconnected/stale states | Plan Yjs/Hocuspocus, authenticated rooms, PostgreSQL durability; row checks remain for settings. |
| publication-number | No user-visible Publication sequence number initially. | distribution-spec.md | Publish result, Link detail | Show timestamp and exact immutable Publication. |
| undo-depth | 100 grouped in-memory editing actions. | authoring-spec.md, demo-authoring-spec.md | Editor Undo/Redo | Actor-scoped collaborative Undo; separate from audit history. |
| empty-chapters | Retain empty Demo Chapter in Draft; block invalid Publish. | demo-authoring-spec.md, demo-ordering-flow.md | Demo chapter rail, publish validation | Never silently delete a Chapter. |
| start-screen | First Screen of first Chapter, including welcome card when present. | demo-authoring-spec.md | Demo editor/player | Reorder updates start and navigation preview. |
| auto-advance | No timed Demo auto-advance initially. | demo-authoring-spec.md | Demo overlay inspector/player | Viewer-controlled navigation only. |
| demo-theme | No per-Demo theme override initially. | demo-authoring-spec.md, themes.md | Demo settings, player | Current publication theme governs shared Demo. |
| crop-coordinates | Crop displays relevant annotations; screenshot replacement removes Step marks. | document-annotation-flow.md | Screenshot annotation/crop/replace | Transform source-relative geometry; warn on replacement. |
| decorative-alt | Informative screenshot needs alt; explicit Decorative allowed only when appropriate. | authoring-spec.md, document-annotation-flow.md | Screenshot alt editor, publish validation | Validate semantic choice. |
| true-redaction | Visual Blur and pixel-removing derivative Redaction are distinct. | authoring-spec.md, document-annotation-flow.md | Image workbench, Media Library | Keep original immutable; Step switches to derivative, existing Publications unchanged. |
| member-analytics | Project Member can view analytics for their Project. | product-spec.md, distribution-spec.md | Analytics permission | Link management remains Owner/Admin. |
| member-audit | Project Member can view content audit history for their Project. | product-spec.md, document-history-flow.md | History permission | Whole-Draft Restore stays Owner/Admin. |
| reader-mode | Public Document opens Scroll; viewer may choose Slides. | document-reader-flow.md | Reader desktop/narrow | Link cannot set initial mode. |
| mode-preference | Reader mode lasts only for current visit. | document-reader-flow.md | Reader mode control | No persistent visitor profile. |
| step-reached | Scroll: half visible about one second; Slides: active slide. | distribution-spec.md, document-reader-flow.md | Reader and analytics explanation | Exclude prefetch/editor preview. |
| completion | Final Document Step threshold or Demo Finish state. | distribution-spec.md, demo-authoring-spec.md | Reader completion, Demo finish, analytics | Define numerator/denominator consistently. |
| unpublish | No separate Unpublish; revoke Link to stop access. | distribution-spec.md | Share actions, revoke states | Publication remains immutable. |
| revoked-analytics | Authorized Project users retain revoked-Link history until purge. | distribution-spec.md | Analytics revoked view | No new events after revocation. |
| consent | Minimal per-Link counts/progress/completion, no persistent visitor profile. | distribution-spec.md | Public reader and analytics help | Review external policy before release; do not expand data. |
| bot-filter | Exclude known crawler/prefetch/failed loads; counts are estimates. | distribution-spec.md | Analytics help | Keep filter definition testable. |
| tracking-toggle | No per-Link tracking toggle; qualifying public views tracked. | distribution-spec.md, distribution-flows.md | Demo Link form `avxxEkcyT9`/`8C0-61b_yd`; Document Share `ysFdkAmSzJ`/`yfggLDDKG2`; historical disabled analytics `D4JcV4jRQg`/`WsIPx5d4bv` | Updated form frames have no toggle. Disabled-analytics pair is not an implementation target. Remaining Link surfaces require review. |
| analytics-export | Defer CSV export. | distribution-spec.md | Analytics action bar | Do not show active Export CSV. |
| public-url | Editable suggested Link slug, unique and never reused within Project. | distribution-spec.md, distribution-flows.md | Demo create valid/invalid/pending/rejected `avxxEkcyT9`/`8C0-61b_yd`, `RJtvbGsgNY`/`v6A4W9sMG2`, `U3WmQNp6GX`/`4HuzNk-yz9`, `eWdLWaTeVP`/`B3A9yVtLWR`; created `VAPotfIfPe`/`oRcl12IRSQ`; unknown `6QgFFfldKJ`/`u_rTTCRK2k`; Document Share `ysFdkAmSzJ`/`yfggLDDKG2` | These 1280×800 and 390×844 pairs were reopened and rendered. The forms show editable slug and URL; created result uses the readable route. Slug collision, edit/list/copy/revoke surfaces still require review. |
| embed-policy | Any website may embed public Link; private routes unframeable. | distribution-spec.md | Embed tab/preview | Same Link expiry, revocation, and analytics. |
| export-retention | Stream if possible; clean access-controlled temporary output promptly. | distribution-spec.md | Export progress/ready/failure | Do not promise a 24-hour retained download by default. |
| export-formats | PDF, packaged HTML, packaged Markdown in first release. | distribution-spec.md, distribution-flows.md | Export format chooser/states | Media packaging and safe URLs required. |
| video-export | Defer Demo video/audio/GIF export; no core Remotion dependency. | distribution-spec.md | Demo Share/export proposals | Mark video frames as future; do not imply shipped capability. |
| font-mixing | Six curated font pairs initially; no arbitrary mixing. | themes.md, appearance-flow.md | Internal theme `o5PGR5Og1M`/`J8A-WhvGSC`; publication theme `mRCzcpH6Oy`/`khWgZh2S2g` | Each control offers a compatible pair, not arbitrary font mixing. All four frames rendered at 1280×920 / 390×844. |
| public-theme | Separate current publication theme from internal app theme. | themes.md, appearance-flow.md | Internal preview/saving/saved/failure `o5PGR5Og1M`/`J8A-WhvGSC`, `QDKYzWjQjz`/`0liuYlVTGw`, `1CKqNcKb6V`/`7mn_DsW2UK`, `ykZf_ANgY2`/`Dhi6Bkl1if`; publication preview/saving/saved/failure `mRCzcpH6Oy`/`khWgZh2S2g`, `pJld866UYy`/`gEMgrAZRro`, `zAbodf6Fvm`/`pn97J_RGWt`, `sO_TLlGq12`/`3K4NqdaeaQ` | Sixteen frames reopened and rendered. Internal and publication save each leave the other scope unchanged. |
| theme-snapshot | All Links use current publication theme; no Link theme snapshot. | themes.md, distribution-spec.md | Publication preview/saved `mRCzcpH6Oy`/`khWgZh2S2g`, `zAbodf6Fvm`/`pn97J_RGWt` | Theme change restyles active Links and embeds without changing immutable Publication content. Public reader/embed examples still need a cross-check. |
| operator-role | No operator UI initially; future operator distinct from Org Admin. | self-hosting-spec.md | Historical operator proposal frames | Do not treat proposal as current build screen. |
| origin-migration | Old public URLs may break on base-origin change; no migration now. | self-hosting-spec.md | Instance/public URL setting proposal | Generate new URLs from current configured base. |
| key-rotation | Opaque database sessions use independent random credentials, not ULIDs. | architecture.md, self-hosting-spec.md | Sign-in/sign-out/session expiry | No scheduled signing-key rotation UI; stable env key only if another signed payload needs it. |
| backup-tool | Defer built-in backup workflow; document operator procedure later. | self-hosting-spec.md | Historical operator proposal frames | No backup button initially. |
| proxy-tls | Defer setup UI/CLI; document tested deployment recipe before production claim. | self-hosting-spec.md | Historical operator proposal frames | No unsupported deployment guarantees. |
| upgrade-rollback | Defer built-in tooling; test migrations and recovery before production claim. | self-hosting-spec.md | Historical operator proposal frames | No rollback button initially. |

## Audit gates

- [x] Every questionnaire ID has one row (56 of 56).
- [ ] Each canonical specification has been reconciled with the settled rule.
- [ ] Each affected Doop family has verified desktop/narrow frame IDs and rendered-content review.
- [ ] Historical frames are labelled in the frame index and cannot be mistaken for implementation targets.
- [ ] No stale Open statement contradicts the accepted decision record.
- [ ] The plain-language implementation handoff links each feature to the verified specification and frame.
