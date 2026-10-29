# Synthetic fixture manifest

All fixtures are synthetic on the dedicated local E2E database. Representative creation journeys used the UI; authorized bulk fixtures used supported authenticated APIs as noted below. Existing data predated this run and must not be altered. Credentials are in separate ignored mode-0600 files; never include them or invitation URLs in this manifest.

| Owner | Entity | Purpose / state | Cleanup |
|---|---|---|---|
| Reviewer A | `Audit-20261029-A`, Alpha, Project One `01M61Y1D7FXF7MDTK5BHW5W48S` | Admin/Project owner; profile display name edited and persisted; desktop workflow and isolation target | Preserve for re-audit. Use UI cleanup only after dependencies are complete, and only these synthetic entities. |
| Reviewer B | `audit-20261029-b@example.test`, B Organization, Project `01M61Y16ZPP87YZR95VXA1D0WR` | Separate Admin and Project owner; no Alpha membership at Project read test; media/content fixtures | Preserve for re-audit; child fixtures and cleanup dependencies are recorded in the local reviewer-b bundle. |
| Coordinator | `audit-20261029-c@example.test`, Gamma | Separate Admin; grew to 101 synthetic Projects and contains Document and Demo fixtures | Preserve for re-audit. Cleanup only after related checks finish. |

Role relationships and mutations are recorded below. No unrelated existing fixture was intentionally deleted. Avoid deleting unowned existing records. Confirm current role matrix and dependencies before any destructive action.

C accepted A's Alpha Member invitation as an existing signed-in user. C is Alpha Member without Project One membership and Gamma Admin; this provides both a multi-Organization actor and an excluded Alpha member. The invitation was created via UI and remains single-use; the original direct clipboard-read attempt was denied; a later controlled paste verified a separate synthetic invitation copy. Do not expose the invitation URL. A owns Alpha's fixture and coordinator owns C's account/Gamma.

C created `Audit-20261029-C Member Project` (`01M61Y9KJDJBNMJ7DYE4THQJC1`) in Alpha; its reloaded roster shows C as Owner. Coordinator owns this fixture and it must be retained through member-owner checks.

A created `Audit-20261029-A Boundary` (`01M61YBNGTSBXMNT8TKZYQJV4M`) as an isolated settings-write boundary fixture. C's excluded-member attempt returned 404; A re-read original name, description and revision 1. Preserve until related tests are complete.

Gamma now contains 101 uniquely named `Audit-20261029-C Page 001`–`101` Projects, created by C via the supported authenticated create API (after the UI creation journey and current validation contract inspection). Their IDs and names are in pagination-fixture-manifest.json (local-only). These are lightweight pagination fixtures; preserve for re-audit. Cleanup only these IDs through supported authorized lifecycle flows after dependent verification; do not bulk-delete other Projects or the pre-existing E2E data.

Reviewer A created invitee D (`audit-20261029-d@example.test`) through a new-account Alpha Member invitation; D is a direct Member of Boundary. A removed and re-added D, then transferred Boundary ownership to D and restored it to A. At that checkpoint A was Alpha Admin and Boundary Owner, C/D Alpha Members, D Boundary Member, C excluded; Boundary revision 6. Later mutations and baseline restoration are documented below. See `desktop/member-removal-outcome.md` and `desktop/ownership-transfer-outcome.md`. Independent session checks were performed by A; preserve this state for further role tests.

At an earlier checkpoint Gamma internal theme was Midnight Signal; Confetti was previewed and canceled. The later checks restored both internal and publication themes to Ossie Pop.

Gamma internal appearance was subsequently saved and reloaded as Confetti, Citrus Field, Atelier and Quiet Current, with dense Projects inspected in each; its internal theme was restored to Ossie Pop. Publication theme remained Ossie Pop throughout these internal-theme checks. This does not establish the full six-theme surface matrix.

Gamma Project Page 001 now contains `Audit Gamma theme guide` Document `01M61Z7228SFD70FXF3274JZWA`, one text-only Step, a Publication and an active local Link. The same Link was opened anonymously after each publication theme change; these reloads generated synthetic visits. Gamma publication theme was restored to Ossie Pop after sampling; internal remained Ossie Pop. Its public URL is retained only in the restricted private directory. Preserve the fixture for re-audit.

C accepted B Organization's Member invitation as an existing account; immediately afterward C's session listed B Member, Alpha Member and Gamma Admin. B owns B Project and will add C as a direct Member for cross-Organization access comparisons. Do not alter B's fixtures without B's coordination. Invitation URL is restricted under `private/`.

B added C as direct Member of B Project. C independently opened the Project at 1280×800 and the protected Project GET returned role Member; C remains Alpha Member/Owner of its own Alpha Project and Gamma Admin/Owner. This establishes distinct Project access across Organizations. B retains ownership of the Project and its content; coordinate before mutations.

B owns collaboration Document `01M61ZTBWVND7XXZC305TNV6J7` in B Project. With B and C in genuinely separate sessions, C changed summary and B observed live; B changed title and C observed live. C Undo restored the initial summary without reverting B's title; both reloaded the same result. Current title `Audit B collaboration updated by owner`, summary `Initial owner summary.` Preserve for re-audit.

B owns blank Demo `01M61ZZH0Z4FPVCA9B2NVZ4FC2` for collaboration. C renamed Chapter and B observed live; B changed Demo title and C observed live; C Undo restored `Workflow` while preserving B's title. Both reloaded and saw the same result. Preserve it for re-audit; it is separate from published Demo.

A removed D from Alpha, verified Boundary inaccessible, then D accepted a new Alpha Member invitation and A re-added its direct Boundary membership. A reports baseline restored: A Owner, D Member; D's synthetic Document and restored Undo-test Step remain. P did not accept its unused Alpha invitation and remains in its own Password Organization. See A's updated outcome/ledger for exact timestamps and screenshots.

C created separate Gamma Page 001 Document `01M620GJWFN8SAJRAK65VCKVT8`, `Audit Gamma offline recovery`, for offline testing. Its summary is `Synthetic offline edit retained after reconnect`; after a roughly 12.5-second browser offline interval, connection was restored and this value survived reload. Preserve for re-audit.

Gamma offline recovery Document metadata now has language `hi-IN` and tags `synthetic`, `recovery`; valid values survived reload after invalid proposal was discarded.

Gamma offline recovery Document now has two synthetic Text blocks, first a moved duplicate containing marker and formatted link, second the original formatted link; both persisted after reload.

The moved duplicate Text block was later deleted for the lifecycle test; the original formatted linked Text remains after reload.

One additional controlled Gamma reader reload raised the Link metrics from 6 to 7 views and 5 to 6 started/completed; all are synthetic point-in-time visits.

A's separate Slug Lab Organization `01M6225FM6H6QRAT74STRZ59RR` contains Pagination Lab Project `01M6229SPKZ1J5VYHKJG0AYJN9` with exactly 101 blank Documents and 101 blank Demos. The first of each was created through the UI, remaining items through the authenticated supported blank-content API; the ID/provenance manifest (local-only) contains no credentials. No Publications, media or direct Yjs/database writes. Retain for re-audit; after dependent scenarios, cleanup only this disposable Project via normal authorized lifecycle and retain local evidence. See pagination outcome (local-only) and search/sort outcome (local-only).

C created Gamma Demo `01M623A2GEAXMV16Z2A3JY80ZN`, `Audit Gamma theme Demo`, through the UI with one synthetic Welcome card and a Finish action for internal-theme editor sampling. It has not been published; retain for re-audit.

Slug Lab now has 101 synthetic invitation records (100 ready, one revoked), including earlier 26- and 28-row checkpoints and two UI-created same-minute Member invitations. Manifest (local-only) contains non-secret IDs and provenance only; copied bearer URLs were discarded or kept restricted as documented by A. Do not send them. Retain for re-audit; after dependent cases are complete, revoke only its remaining synthetic ready invitations through supported UI. Organization deletion availability has not been verified; do not delete unrelated data.

The Gamma theme Link received at least seven additional synthetic iframe loads during the embed theme sample; analytics counts are point-in-time and include this audit traffic. Temporary loopback host stopped.

Gamma theme Demo now has two Chapters: restored empty `Audit second chapter` first and `Workflow` with its Welcome card second; the Chapter survived second Undo and settled reload.

A created a separate Members Lab Organization with A as sole Admin and 100 uniquely named synthetic Members, through supported signup and copied-invitation acceptance with sequential independent sessions. All temporary synthetic Member sessions were signed out; recovery credentials are restricted to mode-0600 private files. The nonsecret manifest (local-only) records IDs and provenance. Its 101-member roster was used for page boundaries; preserve for re-audit. Cleanup must target only these synthetic accounts and memberships through supported administrative flows after dependent checks; no broad database deletion.

C created three additional empty Organizations through the UI for switcher search: Switch 1 `01M625JH41S0865521MYZ25EE2`, Switch 2 `01M625JWVAR2AWN9JSYYR6E641`, Switch 3 `01M625JXQYRH0MXJJE70365MQJ`. C is Admin of each; Gamma was restored as current. Organization deletion availability is unverified; preserve for re-audit and do not delete unrelated data.

A uploaded a single synthetic solid-color 64×64 PNG to Boundary as asset `01M627BCEE71GT007BFW8GAFDQ` for the excluded-member binary access checks. Owner A verified original, thumbnail and download; C was denied those same reads. Retain it for re-audit; later remove only this synthetic asset through the authorized Media Library lifecycle after dependent checks.

C created a separate near-future-expiry Gamma Document Link `01M627TG2AC3BG740XNXSW9N96` through the supported authenticated Link API; it is now expired. The same anonymous reader loaded before the deadline and displayed generic unavailable after real elapsed time and reload. Its address is restricted; the pre-existing active Link was not changed. Retain this expired fixture for re-audit; remove only this audit Link through supported lifecycle after dependent cases if cleanup is needed.

C created a second near-future-expiry Gamma Document Link `01M627XMSZ4ZYFCJTV2KCAPGSA` through the supported API. It is expired and retained. The already-open anonymous reader changed to generic unavailable without reload within the observed post-expiry polling window, and the Step text was absent; its restricted URL is in the local private directory. No clock was changed.

C created and revoked a separate Gamma Document Link `01M628T392HWR42K5K4VJPAZDE` to test revoked-slug reservation; the reuse proposal was rejected and no other Link changed. Retain the revoked fixture for re-audit. Its public URL was not recorded in the shareable report.


## Later bounded fixtures and restored state

A created 26 empty D-owned Alpha Projects for the owner-removal dependency list, a separate empty Guard Project with no eligible transfer candidate, and an empty Candidate Lab Project in Members Lab to exercise 100 eligible transfer candidates. No owner-removal was submitted; transfer review was canceled. See `desktop/d-owned-projects-manifest.csv` and `desktop/candidate-pagination-outcome.md`. Preserve these isolated synthetic fixtures for re-audit.

A created two synthetic accounts and their own Organizations through the UI at tablet widths, accepted Alpha Member invitations, and used an empty Roles Lab Project to exercise role changes and reversible ownership transfer. Direct memberships and Alpha memberships were removed afterward; A remains the Roles Lab Owner and sole Alpha Admin. The new accounts retain their own Organizations. The empty Stale Project was edited, deleted and restored at both tablet sizes; its original name and description and A's sole ownership were restored, at revision 25. See `desktop/tablet-entry-resume-outcome.md` and the tablet lifecycle transcript.

A expired one separate synthetic unaccepted invitation by a guarded single-row fixture update, following the repository's test fixture mechanism. The expired record is retained; no system clock changed. One freshly generated single-use invitation URL appeared in tool output during tablet entry, was accepted by its intended synthetic account and then unavailable to another account; it is excluded from this report and screenshots. See `desktop/seed-expired-invitation-outcome.md` and `desktop/tablet-entry-resume-outcome.md`.

B's Empty Links Lab contains 26 empty Documents and 26 empty Demos, created first through UI and then supported authenticated API, with no Publications, Links or Media. Its IDs and provenance are in `reviewer-b/collection-seed-manifest.csv`. A separate near-future Demo Link expired naturally and remains as a synthetic fixture. The local audit previously exposed one active synthetic Demo Link in tool output; its address is retained only in restricted local material and omitted here. Cleanup only identified synthetic records after dependent re-audit, without altering pre-existing data.

C's empty Gamma Page 101 `01M61YQAQ8C1ZYMCT6YDFPWAHT` was used for scoped client-response-loss settings, delete/restore and direct Member-add checks. Its original description and active state were restored; C remains sole Owner and direct member at revision 11. It has no Documents, Demos, Media or Links. Audit history and recent ordering changed. Retain for re-audit.

Synthetic account `01M62BSKX84MV052WAH15JE48N` and its empty Organizations `01M62BTQJTWBJQFPQN9VXDTF17` and `01M62BWA7HTMQSKYGMC4ES1MB8` were created to test signup and Organization recovery; it remains Admin of both. It temporarily joined Gamma via invitation `01M62BZS7V88M16ZFDXDAP7SCC`, was promoted and returned to Member, temporarily joined Page 101 and was removed from both Project and Gamma. C remains sole Gamma Admin. The accepted invitation record is retained; its URL and generated password are restricted in mode-0600 private files. Another Gamma Member invitation `01M62BNDXB7SG10T0Z0QKDF60Y` was created through a simulated lost response, recovered and revoked; it remains revoked. Do not send or expose invitation URLs. Cleanup only these synthetic entities through supported flows after dependent re-audit; Organization deletion availability remains unverified.

A's formerly empty Roles Lab Project now contains separate synthetic response-recovery Document `01M62CAGV2Z1QS0A7HGSB82ERV` and Demo `01M62CNMHBQPWA51K2TVPXGTW5`, each with one Publication and zero Links per authorized lifecycle GET. No public Links were made. Preserve for re-audit; clean up only these synthetic entities through supported lifecycle flows after dependent checks.

C's Gamma Page 001 now also contains two unused synthetic PNGs generated for the controlled upload check: `audit-c-controlled-upload.png` (`01M62G4QYK9KNQ5S3MTCEB07SN`) and `audit-c-controlled-upload-2.png` (`01M62G68GJ42VS9X842EEW78A0`), each 320×180. The first completed before the fetch hold matched; the second was held before XHR dispatch and then completed. Preserve for re-audit; after dependent checks, delete only these two assets through the authorized Media Library UI, verifying they remain unused. Source PNGs are local audit artifacts.

C created `Audit-20261029-C Empty Guidance Demo` (`01M62HETCM8SJ9RW8H832M8N2Z`) through the Gamma Page 001 UI. It is revision 1 with one empty Workflow Chapter, no Screens and no Publication/Link; preserve it for UX-037 and saved/editor navigation re-audit. Delete only this named audit-owned Demo through the supported UI after dependent verification if cleanup is desired.

A's synthetic Boundary PNG `01M627BCEE71GT007BFW8GAFDQ` was used for a valid same-value Owner metadata positive control after an anonymous denial. Its visible title and empty alt text remain unchanged; the confirmed asset revision was 2 and the Boundary Project revision 30 at that checkpoint. An audit event is expected from source but was not independently read. Preserve these synthetic side effects for re-audit; do not reset revision or history.

For Alpha Members pagination, A temporarily accepted 23 copied Member invitations using existing run-owned Members Lab accounts, without email, then removed precisely those 23 Alpha memberships after confirming Member role and zero owned Projects. The Alpha A/C/D actor IDs and roles and Boundary A/D roster and revision were restored and verified. The 23 accepted invitations and audit records persist as synthetic history; original Members Lab memberships remain. The nonsecret local `desktop/alpha-members-paging-manifest.csv` records IDs and outcome; credentials and any unconsumed invitation material were restricted separately. Two early A API cookie jars were discarded without explicit signout, so server-side session records may remain; no broad account-session revocation was performed. See `desktop/alpha-members-pagination-outcome.md` for the sequence and limits.

A later interrupted prepared-export revocation sample removed and re-added synthetic D in Boundary; the Owner verified A Owner/D Member restored, Project revision 30→32, and D reopened the existing Document. Membership audit events may remain. The lost original D browser session and B's separate export-failure browser were closed or lost without explicit signout, so their server-side session records may persist; no broad revocation was attempted. Earlier revision 30 observations in this manifest are historical checkpoints. See `desktop/export-after-revocation/outcome.md` and `reviewer-b/tablet-export-failure/outcome.md` (local-only).

A later prepared-export continuity guard stopped before any membership change when a synthetic D browser session was lost; its server-side session may persist. Separately, D's denied attempt to add C left the A Owner/D Member roster and Boundary revision 32 unchanged. Both HTTP sessions for that denial were explicitly signed out. See `desktop/export-stable-revocation/outcome.md` and `desktop/member-project-add-boundary/outcome.md` (local-only).

A later persistent-process prepared-export test removed and restored synthetic D's direct Boundary membership. The Owner confirmed the A Owner/D Member roster and a fresh D session confirmed access at Project revision 34; membership audit events may persist. The original D browser attempted signout but its response status was not retained, so a server-side session may remain. Earlier revisions 30 and 32 in this manifest are historical checkpoints. See `desktop/export-persistent-revocation/outcome.md` (local-only).

A same-value settings authorization control advanced synthetic Boundary revision 34→35 while preserving settings and A Owner/D Member roster; its expected audit event was not independently read. Revision 34 in earlier paragraphs is historical. C's Empty Guidance Demo summary was restored empty and verified after reload at revision 3; A's Slug Lab Pagination Demo 001 summary was restored to its original text and independently verified at revision 3. Both may retain synthetic edit history. A's lost browser session may retain a server-side record; its HTTP sessions signed out. B's six-theme Export sweep restored Internal and Publication Ossie Pop and the original font pair after 11 synthetic preset saves; settings/audit history may remain. See `c-demo-offline-edit-outcome.md`, `desktop/demo-offline-edit-a/outcome.md`, `desktop/member-settings-boundary/outcome.md` and `reviewer-b/tablet-theme-export/outcome.md` (local-only).
