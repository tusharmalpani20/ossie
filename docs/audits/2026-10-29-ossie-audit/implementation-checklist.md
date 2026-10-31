# Implementation checklist (audit only)

All tasks begin OPEN. No product changes were made during this audit. Findings are historical observations.

Priority: medium-friction TASK-009, TASK-017, TASK-020, TASK-021, TASK-023, TASK-024, TASK-025, TASK-028, TASK-040, TASK-050 and TASK-052 first; then the remaining Low tasks. Within those groups, select small coherent chunks by shared surface and dependency. Severity describes observed user impact, not implementation effort.

## Implementation tasks

### TASK-001 — Remove repeated signup explanation
Priority/severity: Low. Findings/evidence: UX-001, E-001. Affected surface: signup. User problem and requested change: the lower paragraph repeats the Organization choice. Exact copy: replace the text below the button with “Publishing and sharing stay under your control.” Remove the repeated Organization-choice sentence. Dependencies/decisions: the user approved retaining this publishing and sharing sentence during the audit review.
Acceptance criteria:
- [ ] Anonymous user sees a concise signup form and can identify the invitation path on desktop and both tablet widths.
- [ ] Signup validation and keyboard focus remain usable; verify the default entry theme. Other themes are irrelevant if entry is not theme-swappable.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [x] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: signup retains “Publishing and sharing stay under your control.” and removes the repeated Organization-choice sentence. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); 37 anonymous browser assertions passed at 1440×1000, 1024×768 and 768×1024 covering copy, invitation path, keyboard and local validation; no auth POST or fixture mutation. Temporary evidence: `/tmp/task001-evidence/`; browser and server stopped. Live Doop, actual screen-reader speech and full successful signup were not rerun; independent re-audit remains outstanding. Independent re-audit: VERIFIED on HEAD aad1b86e; original copy/invitation and three-width validation/keyboard criteria passed, with sign-in sibling and per-scenario request checks. Actual AT, native zoom and broader auth lifecycle were not tested. See re-audit.md and fresh evidence. Status: VERIFIED.

### TASK-002 — Make selected collection values legible
Priority/severity: Low. Findings/evidence: UX-002, E-006, E-007, E-010. Affected surfaces: Organization overview Project toolbar, Projects library, Shared Links Content type and Media Library Sort, plus equivalent collection toolbars (B-TMM-E001–E030). User problem and requested change: closed controls truncate selected values; allocate sufficient width and wrap toolbars when needed so the current value remains legible.
Dependencies/decisions: the user approved giving selected values enough space and wrapping toolbars as needed; review sibling toolbar layouts for a consistent shared change.
Acceptance criteria:
- [ ] Admin sees complete selected “Recently updated”, “Name”, “Active Projects” and “Shared with me” values in empty and populated overview and Projects library, “Documents & Demos”, “All statuses” and “Newest first” in populated and no-match Shared Links (B-TSL-E003–E031; populated captures E001/E002/E005/E006/E009/E010/E013/E014/E017/E018/E021/E022 restricted after slug detection), and “Recently added” in populated and no-match Media Library states across all six Internal themes, at desktop and both tablet widths, without blocking search or horizontal overflow.
- [ ] Keyboard operation and focus remain usable; relevant themes and error/loading states retain legible controls. Permission behavior is unchanged.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: one shared wrapping toolbar style allocates selected values sufficient width across Projects/Overview, Shared Links, Media and Document/Demo libraries; the Select primitive and permissions remain unchanged. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); Shared Links suites passed (10 tests, 118 assertions). Corrected task-owned browser matrix passed 324 measurements across 18 populated/empty/no-match states, six non-persisted theme previews and 1440×1000, 1024×768 and 768×1024; 48 keyboard and 24 controlled loading/failure checks passed in their sampled states. An initial 200px width failed the Links measurement and was increased; initial misidentified Overview samples were excluded and replaced by actual Overview observations. Temporary evidence: `/tmp/task002-evidence/`; Link-bearing screenshots are masked. No fixtures created; session signed out and server/browser stopped. Live Doop, physical touch, actual screen-reader output, native 200% zoom and real permission-change flows remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD e9937fe4; six-theme populated/no-match Links/Media matrix, sampled keyboard, loading/error/Retry and native Member loss passed. Direct Links permission/final-integrity helper queries were invalid, leaving outsider denial and final count unverified; full search/keyboard/AT remain open. See re-audit.md and separate fresh evidence. Status: OPEN (PARTIAL).

### TASK-003 — Align profile action order with the shared form convention
Priority/severity: Low. Findings/evidence: UX-003, E-008, E-009. Affected surfaces: profile account details and comparable side-by-side forms. User problem and requested change: profile places Save before Cancel while Create Project uses the reverse. Place Cancel before the primary action, preserving keyboard order and responsive behavior.
Dependencies/decisions: the user approved Cancel before Save changes, with keyboard order matching; inventory other comparable forms to avoid conflicting conventions; no colored footer band.
Acceptance criteria:
- [ ] In profile, Cancel precedes Save changes side by side at desktop and both tablet widths; narrow wrapping remains clear.
- [ ] Editing then Cancel restores the saved value; Save persists after reload; focus and keyboard order follow the visual order.
- [ ] Relevant themes and invalid/pending/error states remain usable. Permission boundaries are unaffected.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [x] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Profile name and password action DOM order now places Cancel before the primary action, matching visual and keyboard order. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); isolated Profile/password suites passed (10 tests, 89 assertions). Task-owned browser checks passed 72 assertions and 65 layout observations across desktop, tablet and narrow widths and six theme previews, including Cancel, Save/reload, invalid/pending/error/unknown recovery and password-form validation without a password update. The temporary synthetic name was restored and verified after reload; session signed out and server/browser stopped. Temporary evidence: `/tmp/task003-evidence/`. Live Doop and actual screen-reader output remain unverified; independent re-audit remains outstanding. Independent re-audit: VERIFIED on HEAD d72c801d; prior layout/name/theme evidence and fresh password traversal, validation/update/pending and Member boundary checks pass. Broader authentication lifecycle and actual AT were not tested. See re-audit.md and fresh evidence. Status: VERIFIED.

### TASK-004 — Describe the first Step position once
Priority/severity: Low. Findings/evidence: UX-004, E-019, B-EV-417/B-EV-418 and B-DKA-E001–E024. Affected surfaces: Document Add Step proposal, Demo Capture handoff and first Finish-card review for an empty Chapter. User problem and requested change: an empty Section says both “at the start” and “at the end”; use “Proposed Step ‘New Step’ in ‘Workflow’, as the first Step.” with actual names.
For the Demo handoff use “Workflow · as the first Screen. Preparation only. Recording has not started.” with the actual Chapter name; preserve the explicit preparation/recording distinction. For first Finish-card review replace both boundary labels with “First Screen in this Chapter”. Dependencies/decisions: the user approved describing the first item once as the first Step or first Screen; retain accurate descriptions for nonempty positions.
Acceptance criteria:
- [ ] An empty Demo Chapter Capture handoff describes the first Screen once and retains the preparation-only message; first Finish-card review shows one first-position label; start, middle and end positions remain accurate for populated Chapters.
- [ ] An author sees “as the first Step” for an empty Section and accurate start, middle and end descriptions when Steps exist, on desktop and both tablet layouts.
- [ ] Adding/cancelling remains correct and keyboard accessible across relevant themes; no permission or loading behavior changes.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: empty Section/Chapter positions now use first-Step/first-Screen wording; nonempty neighbor descriptions and the preparation-only recording distinction remain. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); five focused suites passed (45 tests, 251 assertions). Task-owned browser checks recorded 108 copy observations across 1440×1000, 1024×768 and 768×1024 and six theme previews, including empty and populated Document positions, empty Demo handoff and Finish-card review; no recording was started. Actual Finish addition and populated Demo positions remain browser gaps, with text branches unit-tested. Temporary evidence: `/tmp/task004-evidence/`. Synthetic Document `01M64F4DG1X6ERRE2D9VY5Z7J1` retains two Steps and Demo `01M64F4DGR8F32AS8PZAAA8KYJ` remains empty; browser and server stopped. Live Doop and actual screen-reader speech remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 7f658426; RA004N-O1 reproduces the order-change warning in six held own-write cases while exactly one Step is saved; none appeared in three retained ordinary Owner traces. Sampled failure/unknown recovery, real peer stale review and Member loss passed. Warning semantics, broader Capture/Finish cases and full keyboard/AT remain open. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-005 — Make screenshot attachment confirmation describe success
Priority/severity: Low. Findings/evidence: UX-005, E-020. Affected surface: Document Step screenshot attachment confirmation. User problem and requested change: success retains instructions for a screenshot-less Step. Replace them with “Screenshot attached to [Step title].”
Dependencies/decisions: the user approved the screenshot-attached confirmation using the actual Step title; preserve guidance appropriate to choose, review, cancel and replace states.
Acceptance criteria:
- [ ] After attaching an image, an author sees the Step title and success text with no instruction to attach an image to an empty Step, at desktop and both tablet widths.
- [ ] Cancel, replacement, return to editor, focus and persisted image work in relevant themes and error/loading states; permission checks remain intact.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: confirmed attachment description now names the actual Step; choose/review guidance and historical receipt warning remain. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); focused controller/history suites passed (22 tests, 186 assertions). Task-owned browser checks confirmed Unicode Step title at 1440×1000, 1024×768 and 768×1024 across six theme previews, choice Cancel, saved-asset read, return focus and replacement review/Cancel preserving the original asset. The subsequent post-reload UI check timed out with the Step inspector closed; error/loading and capture-handoff browser cases were not exercised. Temporary evidence: `/tmp/task005-resume.log`, `/tmp/task005-sibling-resume.log` and `/tmp/task005-saved-*.png`. Synthetic Document `01M64FW4N2ACXPM2S5B6BS6MS3` and two images remain; browser and server stopped. Live Doop and actual screen-reader testing remain unverified; independent re-audit remains outstanding. Independent re-audit: FAILED on HEAD 19cbbafe for scoped desktop return-focus visibility. RA005N-O1 records focused Replace moving below the viewport for about one second after image Retry and save; Tab/Shift+Tab restored visibility. Tablet replacement, sampled recovery and permissions passed; full keyboard/AT and broader replacement cases remain unverified. See re-audit.md and fresh evidence. Status: OPEN (FAILED).

### TASK-006 — Use count-aware publication summaries
Priority/severity: Low. Findings/evidence: UX-006, E-021, E-022. Affected surfaces: Document publish review and confirmation, and Project recent work. User problem and requested change: singular counts use plural nouns. For one, show “1 Step in Document order. Prose and supporting blocks are included.” and “1 Section · 1 block · 1 Step · 1 image”; use plurals for other counts.
Dependencies/decisions: the user approved singular wording for one item and plural wording for other counts; check sibling publication summaries for shared formatter opportunities.
Acceptance criteria:
- [ ] One-item and multiple-item counts display grammatically correct nouns in review, confirmation and Project recent work on desktop and both tablet layouts; check zero where valid.
- [ ] Published content, theme and permissions are unchanged; loading/error and keyboard behavior remain usable.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [x] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: existing Demo count formatting is shared by Document publication review/confirmation and Project recent-work Step/Screen labels. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); focused suites passed (63 tests, 493 assertions). Task-owned browser checks verified zero/one/two Steps in review, confirmation and recent work at 1440×1000, 1024×768 and 768×1024; sampled Drafts were unchanged by publication. Six local theme previews and controlled Overview loading/error Retry were sampled. Temporary evidence: `/tmp/task006-browser.log`, `/tmp/task006-resume-final.log`, `/tmp/task006-final-check.log` and associated screenshots. Three synthetic Documents and Publications remain; no Links or images created; browser and server stopped. Browser fixtures had one Section and zero images; other noun counts were unit-tested, and live Demo, actual screen reader and Doop remain unverified. Independent re-audit remains outstanding. Independent re-audit: VERIFIED on HEAD 17c94ea8; prior zero/one/many count and integrity checks plus fresh publication recovery, keyboard, reader-theme and sampled permission checks passed. Actual AT and broader public/lifecycle coverage were not tested. See re-audit.md and fresh evidence. Status: VERIFIED.

### TASK-007 — Retain main collection pagination at zero results
Priority/severity: Low. Findings/evidence: UX-007, E-018, E-023, E-024. Affected surfaces: Projects and Organization Invitations collections; inspect other sibling main collections before choosing shared implementation. User problem and requested change: pagination and page size vanish in true-empty and filtered-zero states. Keep them visible within the collection card with truthful zero status and disabled unavailable navigation; preserve the chosen size. Zero-result popup lists retain their separate hide-pagination convention.
Dependencies/decisions: the user approved retaining main-list controls at zero results, preserving page size and keeping the separate popup convention; inspect each consumer and avoid duplicate shared-component fixes.
Acceptance criteria:
- [ ] The Deleted Projects recovery collection retains its main pagination and page-size control in its zero-result state at desktop and tablet widths.
- [ ] An Admin can inspect/change page size in zero, one and populated authorized Projects and Invitations states; an ordinary Member can do so in authorized Projects states. At desktop and both tablet layouts, disabled page controls accurately reflect availability, and the Member remains denied access to the Invitations management collection.
- [ ] Filtering to zero and clearing retains the chosen page size and correct results; first/next/last pages and reload/back behavior work with a dataset over one page.
- [ ] Relevant themes, loading/error/empty states and permission boundaries remain correct; popup no-match lists continue hiding pagination.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Projects and Invitations retain their existing shared pager for confirmed zero results; Deleted Projects benefits from the same Projects change. Popup guards remain unchanged. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); zero-result Invitation render regressions passed (3 tests, 19 assertions). Task-owned browser checks covered true-empty, filtered, single and populated collections at desktop/tablet widths, page-size persistence, real multi-page Projects navigation, Member denial and popup no-match behavior. The Invitations fixture contained 15 records, so multi-page Invitation navigation was not exercised. Temporary evidence: `/tmp/task007-outcome.md` and related logs. No fixtures or Links created; session signed out and browser/server stopped. Live Doop, physical touch and actual screen-reader output remain unverified; independent re-audit remains outstanding. Independent re-audit: FAILED on HEAD 360a3a43 for the zero-result popup convention. RA007N-O1 records History actor filters retaining their own pager at zero results in Document and Demo at all three widths. Sampled Media popup, keyboard cycles, recovery and permissions passed. Full main keyboard/AT and remaining popup contexts remain unverified. See re-audit.md and fresh evidence. Status: OPEN (FAILED).

### TASK-008 — Simplify ordinary public Demo guidance
Priority/severity: Low. Findings/evidence: UX-008, E-028. Affected surface: public Demo reader final Screen. User problem and requested change: normal crop-fit status adds implementation detail and two statements repeat the completion rule. Remove “Screenshot fits the stage without cropping.” in the normal fit state; replace overlapping completion text with “Choose Finish Demo to complete this Demo.” Preserve meaningful image errors and navigation semantics.
Dependencies/decisions: the user approved one Finish instruction and removal of the normal screenshot-fit message, while retaining useful image errors. Inspect multi-Screen navigation and error states before finalizing copy; do not remove necessary guidance.
Acceptance criteria:
- [ ] Anonymous viewer can understand and complete one- and multi-Screen Demos on desktop and both tablet layouts without redundant completion text.
- [ ] Skip, Chapter navigation, Finish, restart and failure states remain understandable and usable with keyboard and relevant publication themes; completion analytics and permission boundaries remain correct.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: public playback uses one Finish instruction, names current Finish actions when present and otherwise uses neutral guidance; normal public screenshot-fit text is suppressed while errors/loading and private guidance remain. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); focused suites passed (37 tests, 304 assertions). Task-owned anonymous browser checks covered one/multi-Screen keyboard Finish, restart, Skip, Chapter and Previous at 1440×1000, 1024×768 and 768×1024, custom Finish label, controlled image failure/Retry and sampled analytics; scoped Draft and image bytes remained unchanged. Temporary evidence: `/tmp/task008-evidence/`; restricted Link addresses must not be published. Two synthetic Links were revoked; Demo, image and two Publications remain; session signed out and browser/server stopped. Live multiple-Finish combinations, crop/GIF/private regression, physical touch, actual screen-reader speech and Doop remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 6fc6c610; corrected locator enabled public completion/guidance/navigation, six themes and sampled recovery checks to pass; full keyboard/AT, motion and broader variants remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-009 — Restore shell actions on clean Project settings
Priority/severity: Medium. Findings/evidence: B-CSS-E001–E011;  UX-009, E-027, E-030 and C-SDS-E001–E016. Affected surfaces: Project Settings, Organization switcher and account menu. User problem and requested change: switching Organization and signing out are disabled even after saved settings reload. Enable both when clean; for dirty state use a clear unsaved-change guard with Stay/Discard and focus return. Preserve pending-save behavior.
Dependencies/decisions: the user approved enabling both actions when clean and offering Stay/Discard for unsaved changes. Independently replay original behavior and audit existing settings navigation guards before implementation; do not relax authorization.
Acceptance criteria:
- [ ] Owner and Organization Admin can switch Organization and sign out from clean Project Settings on desktop and both tablet layouts; selected context updates and session is revoked as appropriate.
- [ ] With an unsaved edit, each action offers a clear Stay/Discard choice; Stay retains the edit and focus, Discard continues without committing; pending or failed save is handled explicitly.
- [ ] Keyboard, focus, relevant themes, permission boundaries and settings validation/error states remain correct; sibling navigation and browser back are checked for lost work.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; commands and scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: clean shell actions now use the existing guard; dirty navigation offers Stay/Discard and restores focus. A failed sign-out does not permanently bypass the guard. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); navigation tests passed (2 tests, 8 assertions). Task-owned browser checks reported 51 assertions across 1440×1000, 1024×768 and 768×1024, Owner/Admin, clean/dirty actions, save and sign-out failure, pending state, keyboard/focus, six temporary theme previews and old-session rejection. Scoped Project state was unchanged. Local temporary evidence: `/tmp/task009-evidence/`; browser and server stopped. Doop server unavailable; original failure was reviewed in source/audit, not replayed before editing. Actual screen-reader verification and independent re-audit remain outstanding. Independent re-audit: PARTIAL on HEAD 0d7670eb; Owner/Admin shell, sibling/Back and six-theme guards passed, while Member tail remains unverified. RA009F-O1 records first-cycle outside-dialog focus samples with cause unisolated. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

## Investigation queue (not implementation instructions)

- Project search destination focus: four tablet keyboard runs reached a saved Document, but at the 700 ms sample focus was back on Search this project rather than the destination heading (A-TSK-E001–E013). An earlier exploratory sample briefly observed the heading. Compare normal navigation and dialog-close focus timing, keyboard and actual screen-reader announcements before deciding whether destination focus needs a change; do not infer a focus trap or force focus solely from this sample.
- Projects pagination loading: the earlier E-039 mismatch interpretation was incorrect; the screenshot shows ready page 1 and 1–100. Two controlled page-2 → page-1 response holds at 100/page retained a coherent last-confirmed page-2 row/range and explicit updating status before showing page 1 (E-439–E-443). This does not cover other timings, filters, errors or screen-reader announcements. See LOAD-002; no defect or implementation task is established by this sample.

- Project navigation selection during loading: two CDP source frames show a Documents loading view with Overview highlighted (C-NAV-E011; `desktop-normal-0024.jpg` and `desktop-reduced-0010.jpg`). The frames were received about 32 ms after each Forward command began, but command and paint clocks were not calibrated, so exact visible timing and persistence are unknown. A separate controlled Documents response hold and a repeat with requestAnimationFrame DOM sampling showed matching route/heading/selection in all sampled pending, ready and callback states (B-NAV-E001–E028). Those samples cannot account for every painted frame or explain the earlier transient. Repeat with synchronized paint/route instrumentation before deciding whether any change is needed; do not treat this as a confirmed defect.


### Investigation — dialog aria-hidden focus review

The axe 4.12.1 sample on the invalid Create Project dialog returned `aria-hidden-focus` as incomplete (three nodes) in each internal theme (E-188–E-193). This is not a confirmed violation. Settled forward and reverse Tab cycles in one default-theme dialog stayed inside it, and Escape returned focus (E-142); inspect affected nodes and remaining screen-reader behavior and other themes. Record fresh evidence before deciding whether any implementation task is needed.

### Investigation — embedded reader scrolling at a short viewport

On a 768×1024 host with a 752×423 CSS 16:9 iframe, the final-Step notice and footer initially left only the Step heading visible. A clicked the Step and pressed Page Down to reveal its body, then Home returned to the top (TAB-A-E050–E057, TAB-A-EMBED). Tool-generated wheel attempts did not visibly move the embedded reader, but delivery across the frame was not verified; do not call this a confirmed wheel or touch defect. Recheck with a physical mouse and touch device, varied host dimensions and long content before deciding whether a change is needed.

A later instrumented repeat confirmed that the CLI wheel events in that run reached the parent at (0,0), not the embedded document. Direct browser-protocol wheel events at two measured iframe points changed its scrollTop 0→75→0 and exposed the Step body (C-EWC-E001–E037). This resolves the bounded browser-generated wheel scenario; it does not establish what happened to earlier events or verify a physical mouse, touch, other hosts/content or assistive technology.

## Implementation tasks (continued)

### TASK-010 — Align history and image chooser search icons
Priority/severity: Low. Findings/evidence: UX-010, B-EV-088, B-EV-089, B-EV-076. Affected surfaces: Document and Demo history and Project image chooser; Media Library supplies the contained-icon convention. User problem and requested change: magnifier floats above history search field; use one shared contained alignment.
Dependencies/decisions: the user approved aligning the icons inside their fields to match Media Library; inspect shared input styles and the affected consumers.
Acceptance criteria:
- [ ] In both histories and the Project image chooser, the icon is contained and aligned with the text field at desktop and both tablet sizes, including focus and long query.
- [ ] Search, empty/error/loading states, accessible label and keyboard interaction work across relevant themes; authorization remains unchanged.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: History, image chooser and Media use one contained search-icon style; chooser applied-query text wraps to avoid long-query overflow. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings). Strengthened task-owned browser replay passed 66 geometry samples including 54 History/chooser width/theme cells at 1440×1000, 1024×768 and 768×1024, input/dialog and summary bounds, focus and long-query checks; sampled search/Clear, loading/error Retry and Media sibling checks passed. An initial long-query overflow was observed and corrected before the final replay. Temporary evidence: `/tmp/task010-evidence/` and `/tmp/task010-wrap-evidence/`. Reused Drafts remained unchanged; browser and server stopped. Live Doop, physical touch, actual assistive technology, true-empty datasets and new authorization-loss cases remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 8b2b0837; original Step/Screen events and six-theme geometry/recovery passed. RA010-O1 did not recur in 41 traced chooser samples; prior cause remains unknown. Held Cover loading, full keyboard/AT and remaining role/Media failure cases remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-011 — Suppress duplicate history row descriptions
Priority/severity: Low. Findings/evidence: UX-011, B-EV-088, B-EV-089. Affected surfaces: Document and Demo history. User problem and requested change: event summaries exactly repeat headings. Omit summaries only when equivalent apart from punctuation; retain informative change details and actor/time.
Dependencies/decisions: the user approved hiding summaries that only repeat their heading while retaining useful details; check other event types before sharing formatting.
Acceptance criteria:
- [ ] Duplicate events show one useful description; move events retain meaningful positions and all events retain actor/time, on desktop and both tablet widths.
- [ ] Search, accessible reading order and permission boundaries remain correct in relevant themes and loading/empty/error states.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: a shared renderer omits History summaries that duplicate the heading apart from sentence-edge punctuation; meaningful details, actor/time and underlying search data remain. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); focused suites passed (68 tests, 330 assertions). Task-owned browser checks covered seven real event cases across three desktop/tablet sizes and six theme previews (126 row checks), including Document move detail, duplicate events, actor/time, keyboard, search and sampled loading/error Retry; anonymous access was denied. The sampled Demo Chapter move summary contained no position detail to retain. Temporary evidence: `/tmp/task011-evidence/`; four reused Drafts unchanged, session signed out and browser/server stopped. Live Doop and actual assistive technology remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD eb1886c1; original duplicate rows, Demo move, role/removal and sampled keyboard checks passed. RA011F-O1 records immediate Document return focus on BODY; settled focus, true-empty and full keyboard/AT remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-012 — Omit optional screenshot absence from public Document reading
Priority/severity: Low. Findings/evidence: UX-012, E-059–E-064. Affected surfaces: Document reader and embed. User problem and requested change: intentionally absent optional image displays “This Step has no screenshot.” to readers. Remove this notice for intentional absence; retain useful failure/retry for an expected image that cannot load.
Dependencies/decisions: the user approved hiding the intentional-absence notice while retaining useful image failure guidance; distinguish absent media from load failure.
Acceptance criteria:
- [ ] Anonymous reader sees text-only Steps without the absence notice in readers and embeds on desktop and both tablet layouts.
- [ ] Expected-image failure remains distinguishable and recoverable; accessibility, publication themes and public/private permission boundaries remain correct.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: public reader/embed omits the notice for intentionally absent images; private guidance and expected-image error/Retry remain. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); reader/source/navigation/analytics suites passed (30 tests, 162 assertions). Task-owned browser checks covered text-only and controlled expected-image failure in reader and actual iframe at 1440×1000, 1024×768 and 768×1024 across six theme previews; Retry restored the image and anonymous private Draft requests were denied. Both temporary Links were revoked; one new Publication remains, existing Drafts and original image bytes unchanged, and session/browser/server stopped. Temporary evidence: `/tmp/task012-evidence/`; restricted Link addresses must not be published. Live Doop, actual assistive technology and cross-origin embed hosts remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 5a1c1df5; original nonempty prose, reader/iframe, private guidance, failure recovery and revoked/expired samples passed; complete Tab/Contents, actual AT and cross-origin embedding remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-013 — Theme the public Document progress indicator
Priority/severity: Low. Findings/evidence: UX-013, E-059–E-064. Affected surfaces: Document public reader and embed. User problem and requested change: progress fill stays green across unrelated palettes. Use semantic theme-aware fill and retain value text and accessible progress semantics.
Dependencies/decisions: the user approved a theme-matching progress color with the written count retained; inspect the shared progress control and contrast for each theme.
Acceptance criteria:
- [ ] Progress fill follows all six publication themes in one- and multi-Step readers and embeds on desktop and both tablet sizes, with sufficient contrast and visible numeric progress.
- [ ] Keyboard, screen-reader semantics, reduced-motion and permission behavior are preserved; actual progress continues to update correctly.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: native progress track/value explicitly use semantic theme colors while retaining the native element and written count. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); focused suites passed (25 tests, 150 assertions). Task-owned Chromium reader/iframe checks recorded 108 native progress samples across one/two Steps, six theme previews, desktop/tablet sizes and normal/reduced motion; sampled painted fill/track contrast was 4.20–5.17:1, with native accessible range/name and keyboard navigation observed. Temporary evidence: `/tmp/task013-evidence/`; restricted Link addresses must not be published. Two Links revoked, session signed out and browser/server stopped. Firefox painting, live Doop and actual screen-reader speech remain unverified; independent re-audit remains outstanding. Independent re-audit: FAILED on HEAD 19110064. RA013F-O1 reproduced in two fixtures at 1024×768 reduced-motion Scroll: Next focuses Step 2 while progress/current remain Step 1 of 2 and Previous stays disabled. Cause and regression status unestablished. Sampled theme pixels passed; unfinished matrix and AT remain unverified. See re-audit.md and fresh evidence. Status: OPEN (FAILED).

### TASK-014 — Describe active search and filter states accurately
Priority/severity: Low. Findings/evidence: UX-014, B-EV-096. Affected surfaces: Media Library filtered empty state and Organization Members search-only no-match guidance (B-OTM-E001–E030). A blank-query Screenshots filter is labeled as a search; show “Filter: Screenshots” and “No matching media”. When Members has a query and Any role, replace “Try another name or email, or clear the role filter.” with “Try another name or email, or clear your filters.”; retain the clear action.
Dependencies/decisions: the user approved guidance that reflects active search and filter states; preserve the distinct true-empty state.
Acceptance criteria:
- [ ] With blank query and Screenshots filter, an Owner sees the filter named and “No matching media”; query-only and combined cases are accurate on desktop and both tablet sizes.
- [ ] Members search-only guidance does not imply an active role filter; verify role-only and combined states, correct clear behavior, true-empty/loading/error states, keyboard and relevant themes. Member access is unchanged.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Media labels active search/filter states accurately and uses “No matching media”; Members uses the approved generic clear-filters guidance. True-empty, clear and permission logic remain. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); seven focused copy cases passed. Task-owned browser checks covered 126 size/theme cells for query-only/filter-only/combined/no-match and true-empty states, clear/page-size behavior, controlled loading/error Retry and sampled Member access. Initial Members error interception used the wrong Organization and was excluded; a corrected bounded supplement passed. Temporary evidence: `/tmp/task014-evidence/`; no fixtures or data changed, session signed out and browser/server stopped. Live Doop and actual assistive technology remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 4e2d773b; original Media/roster, native inputs, Member access and metadata integrity passed, while full populated-row/app keyboard, settled Clear focus and actual AT remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-015 — Show extension code guidance only when applicable
Priority/severity: Low. Findings/evidence: UX-015, E-074, E-075. Affected surface: portal `/extension/connect` invalid request. User problem and requested change: error state refers to approval and a code that are absent. Hide the approval/copy instruction and code-specific footer for incomplete or invalid requests; retain invalid-request recovery and show code security/expiry guidance when an actual code is issued.
Dependencies/decisions: the user approved showing recovery guidance for invalid requests without instructions for an absent code. Preserve valid approval and token security behavior; installed-extension testing remains separate.
Acceptance criteria:
- [ ] Signed-in user with invalid or incomplete request sees correct recovery without references to a nonexistent code on desktop and both tablet layouts; Back returns to workspace.
- [ ] Valid approval and issued-code states retain applicable security/expiry text; keyboard, focus, error/retry and permission behavior remain correct in relevant themes. Native extension is explicitly out of this re-audit scope.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: invalid/incomplete requests omit approval/copy instructions; the code-specific security footer appears only while a confirmed usable code is available. Existing account, approval, expiry and recovery behavior remains. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); focused render tests passed (7 tests, 44 assertions). Portal-only browser checks covered 108 state/theme cells at desktop/tablet widths, valid approval, masked issued code, controlled clipboard paths, client-clock expiry UI and revocation; no extension exchange or installed extension was used. The synthetic approval was revoked; session signed out and browser/server stopped. Temporary evidence: `/tmp/task015-evidence/`; code values must not be published. Actual server expiry, consumed state, live Doop and actual assistive technology remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 8f45dca8; invalid/approval, natural expiry, consumed/reload, account-change and keyboard samples passed. RA015F-O1 records immediate BODY focus after account change/loss; settled focus, actual AT and themed interruption variants remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-016 — Remove duplicate reset action in empty Members results
Priority/severity: Low. Findings/evidence: UX-016, E-083 and B-OTM-E001–E030. Affected surface: Organization Members filtered zero. User problem and requested change: two identical Clear filters buttons appear in the same card. Retain the toolbar Clear filters and remove the redundant centered action when both have the same effect.
Dependencies/decisions: the user approved retaining the toolbar button and removing the duplicate when both have the same effect. Both actions cleared a search-only query; verify role-only and combined criteria. Projects toolbar Clear may mean search-only and must not be conflated without checking.
Acceptance criteria:
- [ ] Admin sees one clearly reachable reset for search-only, role-only and combined zero states on desktop and both tablet sizes; selecting it clears the intended criteria and restores results.
- [ ] Keyboard focus, true-empty and error/loading states, relevant themes and membership permissions remain correct; Projects and popup reset semantics remain intact.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Members retains the toolbar reset and suppresses the duplicate centered action when both would appear; the fallback remains when no toolbar reset is present. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings). Task-owned browser checks passed search-only, role-only and combined zero states at 1280×800, 1024×768, 768×1024 and 390×844, including keyboard activation and restoring results; 18 temporary theme-preview geometry checks passed. A controlled read failure and unfiltered-zero fallback were sampled; ordinary Member access remained restricted. Temporary evidence: `/tmp/task016-evidence/`; no membership changes, session signed out and browser/server stopped. Live Doop, actual assistive technology, post-reset focus destination and Projects/popup browser regression remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 18f4bc28; original/reset and sampled keyboard/reduced-motion cases passed. Focus remained on BODY for 1,380 settled samples; next Tab reached Manage role and reverse reached Search. Intended focus, actual true-empty and AT remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-017 — Replace stale deletion status after successful Undo
Priority/severity: Medium. Findings/evidence: UX-017, E-084, E-085, B-EV-121. Affected surfaces: Document Step delete/Undo; inspect other block types and Demo sibling operations. User problem and requested change: restored Step coexists with “Step deleted. Your Undo can restore it.” Replace with “Step restored.” only after confirmed Undo (approved by the user); preserve truthful pending, failed and unknown feedback.
Dependencies/decisions: check operation lifecycle and actor-scoped Undo semantics before changing shared feedback.
Acceptance criteria:
- [ ] Member and Owner delete a disposable Step then Undo and see restored content plus accurate non-stale status after saving/reload on desktop and both tablet sizes.
- [ ] Redo, failed/uncertain Undo and peer edits never falsely report success; focus, accessible status announcement, relevant themes and permission boundaries remain correct.
- [ ] Check sibling Document block/Section and Demo deletion/Undo flows without regressing their existing feedback.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [ ] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: completed semantic deletion history now provides feedback only after confirmed inverse and matching current target visibility; stale notices clear for history actions. Keyboard focus recovers after the toolbar control is disabled only if the user has not moved it. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); 14 focused test files passed (70 tests, 768 assertions). Task-owned browser checks reported 45 status assertions and four focus assertions: Owner and Member at 1440×1000, 1024×768 and 768×1024, persisted Undo/Redo/reload, held/lost/rejected responses and keyboard/theme samples. Evidence is local and temporary in `/tmp/task017-evidence/`. Synthetic restored Documents `01M6473X78313F4BN1R1M60HTW` and `01M647C2YKV6F4C9SDCPHCWQJM` remain in the isolated audit database. Browser and server stopped. Live Doop, actual assistive technology and full sibling browser journeys remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 7a0225ce; Owner/Member delayed Undo/Redo across three widths, sampled known/unknown failure recovery, peer deletion and Section/Demo siblings passed. Unknown-recovery settled focus, denied Undo, full keyboard/AT and broader sibling cases remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-018 — Clarify over-limit Media size validation
Priority/severity: Low. Findings/evidence: UX-018, E-086. Affected surface: Media upload queue. User problem and requested change: rounded actual size equals the displayed limit in an exceeds message. Use “This file exceeds the 25.0 MiB limit. Resize and choose it again.” with the actual configured limit.
Dependencies/decisions: the user approved this wording with the actual configured limit; retain server-side enforcement and truthful limits.
Acceptance criteria:
- [ ] For one byte over a configured limit, the Owner and Member see a non-contradictory message on desktop and both tablet sizes; at-limit and much-larger files have correct outcomes.
- [ ] Valid retry, invalid types, queue feedback, accessible errors, relevant themes and permission boundaries remain correct; server enforcement is separately verified.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: the over-limit message states the configured limit without displaying a rounded actual size. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); Media HTTP suite passed (16 tests, 248 assertions), including Owner/Member exact-limit and over-limit declared/streamed cases. Task-owned browser checks covered both roles at 1280×800, 1024×768 and 768×1024, 25 MiB and over-limit files, invalid types and interrupted-upload recovery. Two synthetic uploaded assets were deleted and Media total returned to zero; audit history remains. Temporary evidence: `/tmp/task018-evidence/`; sessions signed out and browser/server stopped. A long three-error dialog clipped its title at 1024×768; the changed message remained readable and baseline reproduction was not performed. Live Doop and actual assistive technology remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD e8488625; boundary, queue focus and actual session-loss samples passed. RA018F-O1 records clipped lower errors; mixed PageDown/programmatic scrolling showed them but native-only whole-queue reachability and AT remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-019 — Show each callout label once
Priority/severity: Low. Findings/evidence: UX-019, E-094. Affected surfaces: Document Tip and Alert private preview; investigate published reader. User problem and requested change: repeated outer and inner labels compete. Remove duplicate outer “Tip” and “Alert” headings while preserving inner labels, icons, content and semantic navigation.
Dependencies/decisions: the user approved showing each label once while keeping its icon and content; confirm public reader and accessible heading/outline behavior before changing a shared rendering pattern.
Acceptance criteria:
- [ ] A Document with Tip and Alert shows each label once per callout in private preview and published reader, without losing content or meaning.
- [ ] Outline navigation and assistive-technology labels remain understandable; verify desktop, both tablet widths and relevant themes.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: the visible Tip/Alert label is now the reader’s single native navigable heading; icon, content and other callout callers remain. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); focused suites passed (38 tests, 308 assertions). Task-owned browser checks covered populated/empty callouts in private/public readers and same-origin iframe at 1280×800, 1024×768 and 768×1024, including Contents/Slides/Previous keyboard focus and temporary theme previews. The Document was seeded in an isolated test schema; publication and Link APIs and readers were real. Link revoked, session signed out, browser/server stopped and test schema/media removed. Temporary evidence: `/tmp/task019-evidence/`. Cross-origin embedding, live Doop and actual assistive technology remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD b9debd43; mixed/empty callouts, keyboard/outline and sampled iframe passed; actual AT, remaining cross-origin matrix and final Draft integrity remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-020 — Make Document metadata fields readable in the inspector
Priority/severity: Medium. Findings/evidence: UX-020, E-095–E-097. Affected surface: Document Draft details metadata inspector. User problem and requested change: side-by-side columns squeeze the Language input, label and error. Stack Language and Tags at full available width, keeping each field's help and error adjacent.
Dependencies/decisions: the user approved stacking Language and Tags; preserve validation, unapplied status, current-value conflict handling, Apply and Discard.
Acceptance criteria:
- [ ] At 1440×1000, 1280×800 and both tablet widths, language/tag labels, input values, help and errors are legible without mid-word fragmentation caused by the layout; inspector remains scrollable.
- [ ] Invalid entries show associated errors and remain unapplied; valid language and multiline tags persist after Apply and reload; Discard restores current values.
- [ ] Keyboard focus and accessible error associations work; check themes and 200% native zoom when available.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [ ] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Language and Tags stack in one shrinkable full-width column at every width. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); five metadata test files passed (29 tests, 185 assertions). Task-owned browser replay passed 36 assertions at 1440×1000, 1280×800, 1024×768 and 768×1024, covering invalid help/error associations, Discard/focus, multiline Apply/reload, six temporary themes and two-session conflict review. Local temporary evidence: `/tmp/task020-evidence/`. Native 200% zoom checks are partial after screenshot timeout; live Doop and actual screen-reader testing remain unverified. Synthetic Document `01M647THYEDT2WCBBKM3Y8QZ6H` remains in the isolated audit database; browser and server stopped. Independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 28071af0; layout, validation, conflict and sampled offline/pending/keyboard passed; exact combined original context, native 200% zoom and AT remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-021 — Identify the account accepting an invitation
Priority/severity: Medium. Findings/evidence: UX-021, E-124. Affected surface: signed-in invitation review. User problem and requested change: users cannot see which account will accept. Display “Signed in as [email]” near Accept and retain Sign out.
Dependencies/decisions: the user approved showing the signed-in email and retaining Sign out; use only the authenticated user’s own identity and preserve invitation semantics.
Acceptance criteria:
- [ ] Existing-account invitation review displays the signed-in email before Accept and accurately updates after sign-out/sign-in as another synthetic account.
- [ ] Existing-member role remains unchanged, consequences remain visible, and keyboard/focus and both tablet layouts work.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: invitation review displays the authenticated account email and resets its preview when the actor changes; long emails wrap. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); isolated invitation HTTP suite passed (28 tests, 537 assertions). Task-owned browser replay passed 33 assertions at 1440×1000, 1024×768 and 768×1024, including sign-out/account switching, signup acceptance, keyboard, existing-member role preservation and used-invitation privacy. Local temporary evidence: `/tmp/task021-evidence/`; secret invitation material is restricted locally and must not be published. Two synthetic invitations were consumed and a new synthetic Gamma Member retained; browser signed out and server stopped. Live Doop and actual screen-reader testing remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD f37a64cb; original roles, identity/switching, six-theme keyboard and sampled recovery passed. RA021F-O1 records immediate BODY focus after Decline/reconciliation; settled focus, signup, expiry and actual AT remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-022 — Simplify read-only Link sharing
Priority/severity: Low. Findings/evidence: UX-022, E-125. Affected surface: published Document Share for a direct Project Member without management permission. User problem and requested change: unavailable Link creation fields consume space; hide the creation form and retain the role explanation and permitted existing-Link actions.
Dependencies/decisions: the user approved hiding the unusable form while retaining the explanation and allowed actions; preserve existing role policy and Owner/Admin form.
Acceptance criteria:
- [ ] Member sees the read-only explanation and permitted existing-Link actions without an unusable creation form; test both existing and zero Links.
- [ ] Owner/Admin can still create and manage Links; access enforcement, keyboard behavior and desktop/tablet layouts remain correct.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: read-only Members no longer see the creation form or footer Create action; unresolved submitted proposals remain disabled and visible with recovery controls. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); focused suites passed (47 tests, 429 assertions) and isolated HTTP suites passed (18 tests, 373 assertions). Task-owned browser checks covered Member/Owner/Admin, existing/zero Links and desktop/tablet widths (18 cells), permitted Member actions, 403 enforcement, Owner/Admin management and idle role loss/restoration. A real in-flight role-loss recovery has an unknown-state screenshot, final POST/GET observations and a separate matching Member-authorized receipt; intermediate sequence JSON was not retained, limiting that proof. Temporary evidence: `/tmp/task022-evidence/`; restricted Link secrets must not be published. Synthetic Links revoked, sessions signed out, browser/server stopped and isolated schema/media removed. Tall manager-dialog clipping was observed at 1024×768. Live Doop, actual assistive technology and Embed/Export execution remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD ba67881d; Member read-only, native manager actions and sampled siblings/role-loss passed. RA022F-O1/O2 record server-close observations and incomplete iframe focus trace; Demo, downloads and AT remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-023 — Associate duplicate Link slug errors with the field
Priority/severity: Medium. Findings/evidence: UX-023, E-129, E-112, B-EV-189/B-EV-190. Affected surface: Document Share Link creation (check Demo sibling). User problem and requested change: duplicate response is at the top of a long dialog and slug remains programmatically valid. Show “This public Link slug or URL has already been used.” beside the slug, mark it invalid, associate the message and focus the field; preserve useful alert and values.
Dependencies/decisions: the user approved an adjacent error and focus on the address field while preserving entered values; apply to confirmed duplicate responses only and retain distinct network/uncertain outcomes.
Acceptance criteria:
- [ ] Creating with an already-used synthetic slug leaves existing Links unchanged, shows the duplicate error adjacent to the field, sets accessible invalid/error association, and focuses the field.
- [ ] Correcting the slug allows creation; syntax errors, failure/retry, keyboard and screen-reader use work at desktop and both tablet widths, including Demo Share if shared.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: confirmed duplicate Create responses retain the rejected slug; the shared Document/Demo dialog associates and focuses the field, without conflating uncertain outcomes. Focus intent is cancelled on subsequent interaction. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); six focused test files passed (59 tests, 620 assertions). Task-owned browser replay passed 52 assertions at 1440×1000, 1024×768 and 768×1024, covering duplicate/corrected creation, syntax, 503 uncertainty and GET recovery, old-value clearing and scoped source preservation. A delayed heading-click focus sample passed; a supplemental different-focus-destination probe timed out during sign-in and remains unverified. All nine task-created Links were revoked; two synthetic Contents and two Publications remain in the isolated audit database. Browser and server stopped. Temporary evidence: `/tmp/task023-evidence/`; restricted Link secrets must not be published. Live Doop and actual screen-reader testing remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 7a181827; original chooser, six-theme duplicate and delayed-focus cases passed. RA023F-O1 records a keyboard replay stop before offending sample was retained; full keyboard/AT remains unverified. Follow-up screenshots with partial background slugs were removed; temporary Links revoked. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-024 — Make overlapping Demo CTAs safe to navigate by keyboard
Priority/severity: Medium. Findings/evidence: UX-024, E-133–E-135, B-EV-200/B-EV-203. Affected surfaces: Demo authoring and private/public playback. User problem and requested change: two default-position CTAs overlap; focus appears on one label while Enter activates another. Prevent silent overlap on creation or provide a clear authoring resolution, and ensure focused action remains visibly distinguishable even for saved overlapping layouts.
Dependencies/decisions: the user approved warning authors and helping resolve overlap, and making keyboard focus unambiguous even when buttons overlap. Preserve intentional positioning and accessible names; test existing saved Demos.
Acceptance criteria:
- [ ] Two synthetic CTAs with identical and partially overlapping rectangles and distinct destinations have unambiguous visible keyboard focus; Enter activates the action identified by that focus.
- [ ] New CTA creation avoids or clearly identifies overlapping defaults; author can resolve positioning without losing content.
- [ ] Verify Tab/Shift+Tab, pointer, private/public readers, both tablet sizes and relevant themes; preserve keyboard and screen-reader access.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [ ] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: focused CTAs rise above overlapping siblings with a visible inset focus ring. Authoring names overlaps and permits position adjustment during new-CTA review without losing proposal fields; intentional overlap remains allowed. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); 15 focused test files passed (78 tests, 549 assertions). Task-owned browser checks passed 79 assertions across 1440×1000, 1024×768 and 768×1024, private/public readers, identical/partial CTA pairs, keyboard, pointer and six temporary theme previews. The created Link was revoked, source screenshot bytes unchanged, and browser/server stopped; synthetic Demo, Publication and revoked Link remain. Local temporary evidence: `/tmp/task024-evidence/`; restricted Link secrets must not be published. Live Doop, actual assistive technology/touch/zoom, cropped-edge and very-long-label cases, and saved-theme matrix remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD aead45c7; prior overlap focus/destinations passed. RA024F-O1 records a mixed-composition keyboard replay stopped before activation; dynamic inventory and immediate failed assertion evidence were incomplete. Member/pointer/motion/AT remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-025 — Keep saved Document actions in view for long text
Priority/severity: Medium. Findings/evidence: UX-025, E-136–E-138, B-EV-206/B-EV-208. Affected surface: saved Document Draft detail; inspect Demo sibling. User problem and requested change: long unbroken title/summary expand the document and push actions offscreen. Constrain the content column and wrap long text; keep actions reachable inside viewport.
Dependencies/decisions: the user approved wrapping long text and keeping actions reachable; preserve full user content and accessible names; isolate title and summary contributions.
Acceptance criteria:
- [ ] Maximum-length unbroken title and summary, individually and together, do not cause page-level horizontal overflow at 1440×1000, 1280×800 or both tablet widths; Edit, History, Analytics and Duplicate remain visible/reachable.
- [ ] Short, Unicode and multiline text remain readable; keyboard focus, 200% zoom and relevant themes work. Check saved Demo and other equivalent detail layouts for regressions.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: saved Document/Demo heading text can shrink and wrap, multiline summaries preserve line breaks, and actions remain bounded and visible after heading autofocus. Shared collection subtitles also wrap. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); focused suites passed (24 tests, 213 assertions). Task-owned browser checks passed 40 layout cases at 1440×1000, 1280×800, 1024×768 and 768×1024, plus 44 supplemental keyboard, multiline/Unicode, theme, persisted-value and native 200% zoom assertions. Final action hit-testing found no occlusion in those cases. Temporary evidence: `/tmp/task025-evidence/`. Ten synthetic blank Documents/Demos remain in the isolated audit database; no Links or Publications were created; browser and server stopped. Live Doop, physical touch and actual assistive technology remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 18584e77; long-text layout/actions, Member/collection and final integrity passed; native 200% zoom, tall-row vertical extent, complete focus and AT remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-026 — Make Link analytics Back match its destination
Priority/severity: Low. Findings/evidence: UX-026, E-145/E-146, B-EV-233/B-EV-234. Affected surface: Link analytics reached from Document Share; inspect Demo Share sibling. User problem and requested change: “Back to Links” opens saved Document instead. Restore the originating Share Link list; if it cannot be restored, label the actual destination accurately and offer a clear route to Links.
Dependencies/decisions: the user approved returning to the originating Share Link list, with an accurately labeled alternative if unavailable; preserve the Project Shared Links origin and handle unavailable content safely.
Acceptance criteria:
- [ ] From a synthetic Document Share Link, View analytics → Back returns to a Links surface consistent with its label and preserves context; keyboard focus is clear.
- [ ] From Project Shared Links, Back still returns to that list; test Demo Share and deleted/unavailable contexts at desktop and both tablet widths.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Share-origin analytics uses validated internal IDs to reopen a fresh Share review for the same Link over Shared Links; unavailable context gets a generic collection fallback. Collection-origin query and Project/summary access-loss behavior remain. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); navigation/analytics suites passed (25 tests, 235 assertions). Task-owned browser checks covered 18 Owner/Member Document/Demo origin and viewport cases, exact collection query return, six actual deletion/fallback/restoration cases, malformed/foreign hints, unsaved metadata guard and removed Project membership privacy. Temporary evidence: `/tmp/task026-evidence/`; Link secrets must not be published. Synthetic Links revoked, sessions signed out, browser/server stopped and isolated schema/media removed. Collection browser coverage used page 1/size 50; other pagination is unit-tested. Live Doop, other themes and actual assistive technology remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD f64e9901; return/fallback/access-loss and dirty-guard samples passed. Analytics full keyboard/AT remains unverified; RA026F-O2 records server-close observations with cause unisolated. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-027 — Name applicable actions in Demo navigation guidance
Priority/severity: Low. Findings/evidence: UX-027, B-EV-243–246. Affected surfaces: Demo publication review missing CTA Screen destination, and the Finish-path repair panel (A-DFR-E001–E014). For the missing CTA use “This CTA’s destination Screen no longer exists.” and “Fix CTA destination”; retain Guide wording for actual Guides. For the sampled CTA-only unreachable-Finish panel use “No Finish can be reached from the Demo start. Add or change a Guide or CTA to reach Finish.” and “The Draft is retained. Add or move Screens, or change a Guide or CTA destination, to repair its navigation.”
Dependencies/decisions: the user approved naming CTA and Guide accurately, mentioning both when either applies; preserve publication guard, locator and repair destination.
Acceptance criteria:
- [ ] A CTA pointing to a removed Screen shows CTA-specific text and repair opens the correct CTA; publishing remains blocked until repaired.
- [ ] Equivalent Guide errors retain accurate Guide wording; CTA-only, Guide-only and mixed unreachable-Finish graphs receive applicable recovery guidance, while all validation and stale-review guards remain intact. Verify Screen/Chapter targets, keyboard and desktop/tablet layouts.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [ ] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: reviewed CTA/Guide destination issues now use their matching object type; unreachable-Finish and retained-Draft guidance names Guide or CTA. Publication blockers, issue locations and repair navigation remain unchanged. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); focused suites passed (52 tests, 468 assertions), and isolated publication HTTP suite passed (14 tests, 179 assertions). Five synthetic blocked fixtures each returned 422 on Publish. Task-owned browser verified a CTA missing-Screen review and keyboard repair at 1280×800; portrait copy passed and a later settled observation showed the correct CTA selected after an interrupted transition assertion. Remaining Guide/Chapter/mixed, 1024-width, Member and stale browser cases are unverified. Temporary evidence: `/tmp/task027-evidence/`; sessions signed out, browser/server stopped and isolated schema/media removed, with no Links or Publications created. Live Doop and actual assistive technology remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD dd8c860a; exact widths, roles/themes, graph guidance and stale repairs passed; full repair-inspector/picker keyboard, actual AT and interruption cases remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-028 — Make copied invitations distinguishable for management
Priority/severity: Medium. Findings/evidence: UX-028, E-167–E-169. Affected surfaces: invitation creation confirmation, Organization Invitations list and revoke review. User problem and requested change: same-minute invitations look identical. Show a stable non-secret reference consistently at creation, in the list, accessible action name and confirmation; never expose an invitation bearer token.
Dependencies/decisions: the user approved a stable non-secret reference shown at creation, in the list and in revoke confirmation; establish an identifier safe for display; optional free-text labels require a separate storage/privacy decision and are not required by this task. Preserve invitation acceptance and authorization semantics.
Acceptance criteria:
- [ ] An Admin can create two same-role invitations within a minute and associate each copied Link with a distinct visible reference in the creation and list/revoke contexts; same-second records are distinguishable too.
- [ ] Keyboard and screen-reader action names identify the intended invitation; revoking one synthetic Link leaves the other usable. No bearer token appears in the list or report.
- [ ] Verify desktop and both tablet widths, expiry/revoked states, and existing invitation flows.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [ ] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: the full durable non-secret invitation ID is shown as Reference in creation/recovery, list and revoke review, and included in Copy/Revoke accessible names; invitation bearer credentials remain separate. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); isolated invitation suite passed (8 tests, 189 assertions), including same-second identifiers, expiry and isolated revocation. Task-owned browser replay passed 29 assertions at 1440×1000, 1024×768, 768×1024 and 390×844, including clipboard association and revoking one without affecting the other. Six task-created invitations across attempts were revoked; clipboard cleared, browser signed out and server stopped. Temporary evidence: `/tmp/task028-evidence/`; any restricted invitation material must not be published. No expired fixture was available for the browser sample; an existing creation-dialog edge clipping issue was observed. Live Doop, physical touch and actual screen-reader testing remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 4c717cf4; distinct references, native creation/revoke and sampled keyboard passed across six themes/three widths; actual expiry, clipboard association, reverse/radio keyboard and AT remain unverified. The report records a task-session clipboard clear with OS isolation unconfirmed. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).


### TASK-029 — Display Guide coordinates without floating-point noise
Priority/severity: Low. Findings/evidence: UX-029, B-EV-267/B-EV-268/B-EV-270. Affected surface: Demo Guide position inspector; inspect sibling coordinate controls. User problem and requested change: a saved 55% value displays `55.00000000000001`. Format equivalent values concisely without silently changing stored coordinates or valid input precision.
Dependencies/decisions: the user approved concise display without changing the actual position or losing precise adjustments; preserve at least the advertised 0.1% Shift+Arrow increments; don't infer actual geometry drift.
Acceptance criteria:
- [ ] Enter 55%, apply and reload: the field presents a concise equivalent and the rendered position remains unchanged.
- [ ] Fractional and boundary values, keyboard increments and precise valid input survive editing/reload; inspect sibling position controls and both tablet widths.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Guide percentages are shortened only when they round-trip to the same coordinate; untouched axes retain their original double and stale review preserves the local proposal. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); focused suites passed (39 tests, 211 assertions), plus four pure server-validation tests (12 assertions). Task-owned two-actor browser checks covered 55%, fractional and boundary values, 0.1% keyboard movement, reload, rendered geometry and explicit stale-peer review at 1280×800, 1024×768 and 768×1024. Temporary evidence: `/tmp/task029-evidence/`. No Publication or Link created; browsers closed, server stopped and isolated schema/media removed. Signout requests returned 415; session records were removed with the isolated schema. Live Doop, alternate-theme matrix, drag gesture and actual assistive technology remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 7d13f08f; Guide precision and CTA persistence passed. RA029-SIB-01 confirms CTA fields show a long decimal at all three widths; sampled stored coordinates/geometry were preserved. Highlight/Text-note and broader keyboard/AT remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).


### TASK-030 — Avoid duplicate Tab stops in roving lists
Priority/severity: Low. Findings/evidence: UX-030, E-373–E-376, E-409–E-413, B-TE-064–073, B-TE-996, B-DME-005/B-DME-006 and A-TSK-E001–E013. Affected surfaces: inline Document Contents, Draft Contents dialog, Demo outline, Project image chooser, Project search results and equivalent roving lists with nested actions. User problem and requested change: reverse Tab focuses both a row's child button and same-label parent list item; coordinate sequential and roving focus so each action has one predictable stop in each direction.
Dependencies/decisions: the user approved one predictable Tab stop per action while retaining keyboard navigation. Preserve row arrow-key navigation and Enter activation, accessible names, visible focus, dialog containment and return; review equivalent shared list consumers before changing a shared primitive.
Acceptance criteria:
- [ ] On a one-Step and a multi-Section/Step Document, forward and reverse Tab each reach each intended Contents action once per cycle, on both desktop widths and both tablet widths.
- [ ] On Demo outline, Project image chooser and Project search results, forward and reverse Tab each reach intended actions once; image selection, cancellation and search-result navigation remain correct at both tablet widths and desktop.
- [ ] Up/Down and Home/End move among rows and Enter opens the intended item; focus is visible, remains in the open dialog, and returns to Open Contents after Escape.
- [ ] Check a screen reader for intelligible names and position, and inspect equivalent picker/list consumers in relevant themes for navigation regressions; preserve permission behavior.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [ ] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: shared VirtualList avoids an extra wrapper Tab stop when a nested sequential action is available, retains fallback focus for other rows and handles dynamic disabled/hidden controls. Numeric-zero item presence also uses explicit undefined checks. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); opt-in mounted-browser suite passed (5 tests, 80 assertions), including virtual Home/End, dynamic controls, dialog containment and numeric-zero regression (which failed before correction). Task-owned actual-app checks covered Document Contents and Demo outline at desktop/tablet widths, and picker/search at 1280×800, 1024×768 and 768×1024; 403 focus observations showed no focused wrapper stops and no horizontal overflow. Keyboard-driven focus was checked separately from initial programmatic focus. Synthetic content remained revision 1; session signed out, browser/server stopped and isolated schema/media removed. Temporary evidence: `/tmp/task030-evidence/` and `/tmp/task030-mounted-tests.log`. Live Doop, alternate-theme matrix and actual screen-reader speech remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 261b6abc; Document, picker and search sampled traversal passed, and the earlier Enter timeout did not recur. Exact tablet return target, Demo Screen activation, one clipped focus sample and actual AT remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-031 — Clarify recovered invitation and resolved revocation copy
Priority/severity: Low. Findings/evidence: UX-031, E-424, E-426, E-427. Affected surfaces: recovered invitation creation and resolved invitation revocation status. User problem and requested change: the recovered result repeats the unavailable-link/revoke instruction; the revoked-state dialog keeps a pending-action question heading. Use “This invitation is ready, but its link can no longer be retrieved. Revoke it before creating a replacement.” once, and use “Invitation status” for the resolved status while retaining “Current status: revoked” and Close.
Dependencies/decisions: the user approved one recovery instruction and a status heading after revocation. Preserve non-secret reference, role, expiry, invitation secrecy and all permission and state-check behavior; do not imply who revoked the invitation.
Acceptance criteria:
- [ ] Recovered Ready creation presents the reference, role, expiry and replacement instruction once, with no retrievable URL; pending and error states remain accurate.
- [ ] A resolved revocation check has a status-oriented heading and accurate current status; Ready, revoked, expired and used outcomes remain distinguishable and correctly targeted.
- [ ] Check keyboard and focus behavior, access boundaries and relevant themes on desktop and both tablet widths.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: recovered Ready invitation guidance appears once; resolved checks/revocation use Invitation status while retaining role, reference and current status. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); mounted component tests passed (3 tests, 35 assertions), and authenticated invitation HTTP tests passed (8 tests, 189 assertions). Task-owned portal checks covered recovered Ready at 1280×800, 1024×768 and 768×1024, Ready/revoked/expired/used checks, pending/failed recovery, normal revoke and keyboard focus; expired/used were synthetic database transitions. Member browser permission follow-up timed out and was interrupted by teardown; HTTP authority tests passed. Temporary evidence: `/tmp/task031-evidence/`; no bearer URLs/tokens retained in evidence. Owner signed out, browsers/server stopped and isolated schema/media removed; Member signout was not verified. Live Doop, alternate themes and actual screen-reader speech remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 0f9632ec; recovered/resolved copy and sampled themes/keyboard passed. RA031-O1 reproduced BODY focus outside the open dialog during pending and for over one second after resolution in 24 checks; subsequent Tab entered the dialog. Cause, actual expiry and AT remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-032 — Explain pending Draft control readiness
Priority/severity: Low. Findings/evidence: UX-032, LOAD-C-008, E-479–E-483 and DESK-E226–DESK-E230. Affected surfaces: Document and Demo Draft cover and equivalent icon/metadata controls where the same readiness logic applies. User problem and requested change: during a held receipt check the Draft says All changes saved while the disabled cover action lists several possible prerequisites without identifying the active pending state. When the pending check is reliably distinguishable, use “Checking whether cover changes are available.”; preserve accurate separate feedback for connection, unsaved, conflict, failed or denied states.
Dependencies/decisions: the user approved a specific message when a pending check is reliably known. Do not weaken permission checks, infer an unconfirmed reason, expose sensitive details, or promise eventual availability. Preserve disabled control behavior and other actions.
Acceptance criteria:
- [ ] A known pending readiness check has a truthful, concise explanation; a completed check enables appropriate controls only when all actual prerequisites are satisfied.
- [ ] Disconnected, unsaved, pending other action, failed and denied cases have accurate distinct feedback, including combined blockers, without implying authorization success.
- [ ] Check keyboard and screen-reader announcement and focus, relevant themes and both tablet widths; exercise Document and Demo cover, icon and metadata separately where they share the readiness condition.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: explicit live receipt-check state drives control-specific pending guidance for Document cover/icon/metadata and Demo cover; combined blockers retain existing guidance and disabled/authorization predicates remain. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); focused suites passed (87 tests, 606 assertions). Task-owned browser checks covered out-of-order receipt success/failure, retained metadata proposals, retired Document→Demo scope, Demo pending/failed/ready states and a settled disconnected guard; both Drafts remained revision 1. A denial attempt was rejected by the Project-owner membership foreign key, so actual role-loss browser proof remains unverified. Temporary evidence: `/tmp/task032-evidence/`; Owner signed out, browser/server stopped and isolated schema/media removed. Live Doop, alternate themes and actual screen-reader speech remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 647d0aa7; cold entry, themes, combined blockers and fresh-denial retirement passed. RA032F-O1 records cached ready UI after an old authorized response was delivered following removal; subsequent chooser requests returned 404 and retired the UI in 221–269 ms in four cases. Automatic detection timing and AT remain unverified. RA032-O1 did not recur in controlled focus traces. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-033 — Keep primary dialog content and actions visible
Priority/severity: Low. Findings/evidence: UX-033, E-491 and B-XSV-E001–E022 (original E-485/E-489/E-490 captures restricted because a filename matched a synthetic Link path component). Affected surfaces: Document HTML/PDF Export ready panels, Demo publication review and Create Project and Document metadata validation at short effective heights/200% zoom (A-ZA-E007, A-ZA-E009, A-ZA-E016–E021; A-ZPV-E001–E027; A-ZMD-E001–E028; A-ZKM-E001–E022; A-THR-E001–E020; B-TPP-E001–E025; B-STE-E001–E018). A ready heading appears while Download starts below the visible dialog body; keep the ready status and next action visible together. In the sampled zoomed review and tablet History restore review, action context or controls start below the visible body; reflow or compact the footer so issue context and a corrective action are visible where space permits, retaining access to every action. After invalid Create Project or Document metadata submission, keep the focused field label and its error visible together where space permits, preserving correct focus and associations.
Dependencies/decisions: the user approved showing the ready message and Download together while retaining settings and avoiding unexpected focus movement. Preserve access to settings, avoid unexpected focus movement and preserve truthful preparation and authorization behavior. Do not claim a broken export or infer a universal scroll failure.
Acceptance criteria:
- [ ] Ready status and Download are visible together at desktop and both tablet widths, without unexpected focus changes; full settings remain reachable.
- [ ] At 200% browser zoom and short effective heights, the Demo review and History restore review show actionable context and reachable controls without hiding footer actions, and the focused invalid Create Project and Document metadata fields retain their visible labels and errors where space permits; keyboard focus and scrolling still reach every action. Keep a stale export source explanation and recovery discoverable near disabled preparation; check pending status and Cancel, HTML/PDF/Markdown, short and long content, pointer/keyboard scrolling and screen-reader behavior.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [ ] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: export status/actions render in the existing Share footer; settings remain scrollable. Short-height publication and Restore footers reflow, and invalid-field focus scrolls its field context into view. GPT-6.1 Sol implementation reviewed by coordinator and a separate code reviewer. `bun run check` passed (Vite size warnings); focused suites passed (34 tests, 245 assertions), and mounted layout suite passed (5 tests, 176 assertions). Task-owned portal checks prepared real PDF/HTML/Markdown, checked ready geometry at desktop/tablet and short effective sizes, pending/failure/stale recovery, invalid Project/metadata fields and sampled publication/Document Restore review layouts. Download and Restore were not executed; actual Demo Restore review timed out. Native 200% zoom did not activate; 640×400/384×512 effective reflow was sampled. Temporary evidence: `/tmp/task033-evidence/`; session signed out, browser/server stopped and isolated schema/media removed. Live Doop, alternate themes and actual screen-reader speech remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD bf4bf0fc; sampled export geometry and Demo issue text keyboard reachability passed. RA033F-O1 records one traversal with outside-dialog focus samples, not reproduced in continuation. Native zoom and Create Project/History remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-034 — Name the collection in initial read errors
Priority/severity: Low. Findings/evidence: UX-034, DESK-E231–DESK-E233, B-PKE-001–B-PKE-004, B-DHR-E001–B-DHR-E004 and B-MLH-E006–E007. Affected surfaces: Organization Invitations, Project image chooser, Media Library and Demo History initial reads. User problem and requested change: generic “confirm the result” language leaves an initial read unclear. Use “Couldn't load invitations. Try again.”, “Couldn't load Project media. Try again.” and “Couldn't load Demo history. Try again.” respectively; retain the contextual Retry controls. In Media Library, REMOVE the generic uncertain-result sentence because the existing “We couldn't show your media” heading and Retry already identify the failed read and recovery.
Dependencies/decisions: the user approved specific loading-error messages while retaining Retry and distinct uncertain-change wording. Distinguish read failures from uncertain mutations; do not weaken access or misrepresent an authorization denial as a retryable network error.
Acceptance criteria:
- [ ] Each sampled initial read error names the collection and its Retry restores the correct authorized results.
- [ ] Verify stale-list refresh, HTTP/network errors and denied access separately; preserve mutation-specific uncertainty copy, focus and accessible announcements at desktop and tablet widths.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Invitations, Project media picker and Demo History use collection-specific read-failure copy; Media Library keeps its named heading and Retry without the redundant generic sentence. Explicit 4xx/authority and mutation-uncertainty paths remain distinct. GPT-6.1 Sol implementation reviewed by coordinator and a separate code reviewer. `bun run check` passed (Vite size warnings); focused tests passed (8 tests, 93 assertions), and mounted component tests passed (4 tests, 29 assertions). Task-owned portal checks covered loading/error/Retry across the four surfaces at 1280×800, 1024×768 and 768×1024, stale History and Media network abort. After actual Member removal, Project/media/History returned 404 and Invitations 403, with private data retired; Owner media read remained 200. Temporary evidence: `/tmp/task034-evidence/`; sessions signed out, browser/server stopped and isolated schema/media removed. Alternate themes and actual screen-reader speech remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD e693f616; actual abort/Retry and sampled stale/denied/mutation cases passed. RA034-O1 picker disappearance did not recur in sampled captures; prior cause remains unverified. Full keyboard/AT, broader roles/themes and race variants remain open. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-035 — Orient saved and reviewed views during loading
Priority/severity: Low. Findings/evidence: UX-035, LOAD-C-010, E-497–E-501. Affected surfaces: private reviewed Document Draft preview waiting on current publication appearance and the separate saved Demo inspection view (B-DCE-001–B-DCE-003). User problem and requested change: the reader is otherwise blank beneath a truthful loading line. Preserve the status and Back control; show neutral decorative placeholders for title/summary, mode controls, Contents rail and main reader card, with a stacked narrow layout. Starting dimensions: reader title and summary bars up to 300×32 and 360×16 CSS px, two 80×44 mode placeholders, a 256×180 Contents rail and a flexible card at least 180 px high; stack the rail above the card on narrow layouts. For saved Demo, reserve two title bars up to 280×30, an action area up to 320×160 and a flexible content area at least 240 px high; stack title/actions when they cannot fit. Cap blocks at available width and validate against actual responsive geometry; these are proposed starting targets, not a prediction of content.
Dependencies/decisions: the user approved responsive, non-interactive loading placeholders with reduced-motion support. Never show invented or unauthorized content, interactive fake controls, forced focus, misleading success or a fixed minimum delay. Use neutral semantic tokens in all six themes and static placeholders, including under reduced motion.
Acceptance criteria:
- [ ] Both controlled pending states have truthful named status and appropriate neutral placeholders at desktop and both tablet widths; retain `aria-busy` and Back where already present, and hide decorative placeholders from assistive technology.
- [ ] Ready, empty, denied and failure/Retry transitions preserve correct access and focus; check layout shift and fast responses, all six themes, reduced motion and actual screen-reader announcement.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [ ] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: static, decorative, aria-hidden reader and saved-Demo placeholders render only during their actual loading branches; no content or controls are fabricated. Confirmed denied appearance now says unavailable. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); focused tests passed (9 tests, 51 assertions), and mounted tests passed (3 tests, 362 assertions). Task-owned portal checks covered held reads at 1280×800, 1024×768, 768×1024 and 390×844, 503 Retry, ready states and actual Member access removal without private content exposure. One initial untraced ready sample found focus on the dialog container; a settled traced repeat retained Back with no automatic focus call, so its cause remains unknown. Temporary evidence: `/tmp/task035-evidence/`; sessions signed out, browser/server stopped and isolated schema/media removed. Live Doop, screen-reader speech, numeric layout-shift measurement, actual Organization theme saves and nonempty saved-Demo ready state remain unverified; independent re-audit remains outstanding. Independent re-audit: FAILED on HEAD e1ac60b3. RA035F-O1 reproduced focus moving from a user-chosen connected Search button to Demo H1 after loading in all eight sampled cases; Document retained Back. Empty/denied/reduced-motion samples passed; full keyboard/AT and broader roles/themes remain unverified. See re-audit.md and fresh evidence. Status: OPEN (FAILED).

### TASK-036 — Provide recovery for an unavailable thumbnail
Priority/severity: Low. Findings/evidence: UX-036, LOAD-C-014, DESK-E237–DESK-E242. Affected surface: Media Library asset thumbnail; inspect picker/detail siblings. User problem and requested change: “Preview unavailable” gives no visible way to recover; provide an accessible “Retry preview” action when safe, or explicit reload guidance if in-place retry is unavailable.
Dependencies/decisions: the user approved an accessible Retry preview action where supported, or reload guidance otherwise. Preserve asset metadata, media permissions and the distinction between preview failure and lost original; avoid nested controls and unbounded automatic retry.
Acceptance criteria:
- [ ] A transient failed thumbnail exposes a clear keyboard-accessible recovery path and restores the preview after the response succeeds; repeated failure remains understandable.
- [ ] Verify denied access, multiple assets, focus and screen-reader announcement, picker/detail siblings, desktop and both tablet widths; do not imply asset deletion.
Implementation:
- [x] Change implemented; implementing agent: task016; included in the same commit as this record.
- [x] Relevant tests/checks completed; results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Library offers keyboard-accessible manual preview retry with status and retained focus; picker provides reload guidance without nested controls; Detail retains its existing retry. Access checks guard retries; original media and metadata remain unchanged. Implementing agent task016; coordinator reviewed changes. `bun run check` passed (chunk-size warnings); mounted tests passed 5 tests/28 assertions and native media suite passed 16 tests/248 assertions. Browser checks covered repeated and recovered failures, two assets, keyboard focus, Detail and picker, deleted assets, denied Member access, and 1280/1024/768/390 widths. Temporary local evidence: `/tmp/task036-evidence/`, `/tmp/task036-mounted-final.log`, `/tmp/task036-check-final.log`. Final failed-refresh-after-success correction and delayed-response cases were tested mounted only. Actual screen-reader speech, tablet keyboard sweep and live Doop comparison remain unverified. Independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 833eb672; actual network abort/recovery, sampled keyboard/denial/deletion and picker reload passed. Actual AT, broader interruption/access variants and some Library focus boundaries remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-037 — Tailor empty saved Draft guidance to the content type
Priority/severity: Low. Findings/evidence: UX-037, B-DCE-002, B-ECE-001–B-ECE-003. Affected surfaces: saved empty Demo and Document inspection views. User problem and requested change: the Demo receives Document Text block advice and both kinds mention Section and Chapter. For one empty Chapter use “1 empty Chapter saved. Open Edit Demo to add a Screen.” For one empty Section use “1 empty Section saved. Open Edit Document to add a Step or Text block.”
Dependencies/decisions: the user approved content-specific empty-Demo and empty-Document guidance. Preserve the correct saved-state meaning, authorization, Edit action and existing content; use correct dynamic singular/plural counts.
Acceptance criteria:
- [ ] Empty saved Demo uses Chapter/Screen guidance and empty saved Document uses Section/Step or Text guidance; neither shows the other content kind's terms.
- [ ] Verify zero, one and multiple empty containers, permitted actions, desktop and both tablet widths, and screen-reader reading order.
Implementation:
- [x] Change implemented; implementing agent: task016; included in the same commit as this record.
- [x] Relevant tests/checks completed; results recorded below.
Independent re-audit:
- [ ] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Saved empty Demo and Document views now use the approved content-specific guidance with singular/plural counts. Coordinator reviewed task016 implementation. `bun run check` passed (chunk-size warnings). Browser checks covered one and three empty containers for both kinds at 1280, 768 and 1024 widths, DOM reading order, enabled Edit, Owner/Member editor entry and unchanged saved content. Canonical validation rejects zero containers for both kinds before persistence. Temporary local evidence: `/tmp/task037-evidence/`, `/tmp/task037-check.log`. Actual screen-reader speech and live Doop comparison remain unverified. Independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 9857e600; saved guidance, twelve native saves, sampled peer propagation, themes and fresh denial passed. RA037-O1 follow-up observed Bun close callback 1005 followed by server console 4003 on exit, with successful authorized reads and saved revisions; the exception mechanism and client close event remain unverified. Actual screen-reader reading order, full keyboard and broader interruption/access cases remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-038 — Keep saved and editor views consistent across refresh
Priority/severity: Low. Findings/evidence: UX-038, E-518–E-526, DESK-E245–DESK-E251 and B-VRE-001–B-VRE-006. Affected surfaces: saved Demo and Document editor route transitions. User problem and requested change: after changing modes, the address may still encode the prior mode, and reload reopens that prior view. Synchronize route state with the actual saved or editor view after successful transitions.
Dependencies/decisions: the user approved synchronizing the selected view with its address so refresh returns to it. Preserve capture return and existing deep links, authorization, current Draft and unsaved-work guards; choose browser history behavior deliberately and do not silently reset editor state.
Acceptance criteria:
- [ ] For saved→editor and editor→saved, creation and collection entry, a refresh and copied address restore the selected view in both Document and Demo.
- [ ] Verify browser Back/Forward, direct and capture return links, focus, dirty/saving/disconnected states and desktop/tablet widths without losing content or bypassing access checks.
Implementation:
- [x] Change implemented; implementing agent: task016; included in the same commit as this record.
- [x] Relevant tests/checks completed; results recorded below.
Independent re-audit:
- [ ] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Accepted saved/editor switches push a history entry and synchronize the address and view; guarded Back/Forward, capture returns, Demo Preview and unrelated query state are preserved. Coordinator reviewed task016 implementation. `bun run check` passed (chunk-size warnings); focused tests passed 6 tests/26 assertions. Native full-App browser checks passed 6 tests/39 assertions and the corrected dirty-proposal test passed separately (1 test/6 assertions). Coverage included both kinds at desktop/tablet widths, refresh and copied links, history, creation/collection, focus, capture URL handling, held save, disconnection and Member access loss. Temporary local logs: `/tmp/task038-check-final.log`, `/tmp/task038-mounted-final.log`, `/tmp/task038-dirty-final.log`. Final seven tests were not rerun as one suite; successful extension attachment delivery, actual screen-reader speech and live Doop comparison remain unverified. Independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 6953928b; tablet creation/refresh for both kinds, a Document held-save Back guard, and controlled offline edits/reconnect passed in the sampled cases. Canonical capture return, Demo held save and post-save return, Member access loss, dirty refresh and full focus/AT remain unverified. RA038-O1 records server-console 4003 observations with cause unisolated; no lost edit is established. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-039 — Return keyboard focus to the Document Preview trigger
Priority/severity: Low. Findings/evidence: UX-039, DESK-E254–DESK-E260, B-DKE-002–B-DKE-004/B-DKE-008–B-DKE-010, E-529–E-532 and reviewed-preview baseline E-533–E-536. Affected surface: private Document Draft preview opened from the editor. User problem and requested change: Back to editor and Escape focus Review & publish instead of the invoking Preview Document button. Restore focus to Preview when present and enabled, with a meaningful visible fallback otherwise.
Dependencies/decisions: the user approved returning focus to Preview when available, with a sensible fallback. Preserve review/publish and Share return focus, current content and authorization; do not activate controls or infer that the separate Demo heading focus is defective.
Acceptance criteria:
- [ ] Keyboard Preview → Back and Preview → Escape return visible focus to the initiating Preview control at desktop and both tablet widths; repeat without modifying Draft content.
- [ ] Verify missing/disabled trigger fallback, reviewed Publication preview, Share/review dialogs, focus visibility and actual screen-reader announcement.
Implementation:
- [x] Change implemented; implementing agent: task016; included in the same commit as this record.
- [x] Relevant tests/checks completed; results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Direct Document Preview returns focus after the editor remounts to the enabled Preview trigger, with a visible editor-heading fallback. Review and Share retain their existing return paths. Coordinator reviewed task016 implementation. `bun run check` passed (chunk-size warnings); browser tests passed 3 tests/95 assertions, including 12 Back/Escape repetitions at 1280/768/1024 widths, visible unobscured focus, unchanged Draft, controlled missing/disabled fallback and reviewed-reader/Review/Share paths. Temporary local logs: `/tmp/task039-check-final.log`, `/tmp/task039-mounted-final.log`. Actual screen-reader speech, live Doop comparison and immutable published-copy read remain unverified; fallback conditions were controlled in a real-hook fixture. Independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 5f87da6a; direct Preview focus, actual disabled-trigger heading fallback across sampled roles/widths, and earlier reviewed/published/Share returns passed. Same-editor missing-trigger fallback and screen-reader speech remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).


### TASK-040 — Restore and confirm Demo collaboration after reconnect
Priority/severity: Medium. Findings/evidence: UX-040, E-553–E-559 and contrasting A-OFF-E001–A-OFF-E008/A-OFR-E001–A-OFR-E008/A-GMR-E001–A-GMR-E008/A-GMC-E001–A-GMC-E008 and controlled proxy recovery A-PRX-E001–E011 and A-GPX-E001–E013. Affected surface: Demo editor after an offline edit and restored connectivity. User problem and requested change: one editor remained sync-unconfirmed after two reconnect attempts even though a saved read contained the synthetic edit; investigate and reliably reconcile connection and saved state without losing local work.
Dependencies/decisions: the user approved investigating before choosing a fix, protecting edits and retaining truthful status and recovery. Preserve current authorization checks, uncertainty messaging, unsaved edits and undo boundaries; do not infer that the sampled marker was lost or assume the cause of A’s successful recovery.
Acceptance criteria:
- [ ] Reproduce C’s offline-edit sequence and A’s successful variant with instrumented connection and saved-state observations; reconnect confirms a persisted Draft without requiring an unsafe reload.
- [ ] Test multiple offline durations, pending and unsaved edits, failed/repeated reconnect, reconnect while access is revoked, and safe fallback without data loss or bypassing authority.
- [ ] Verify Document and Demo, desktop and tablet widths, keyboard focus and actual screen-reader announcements; capture fresh evidence.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [ ] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: explicit recovery deduplicates attempts, confirms authority before and after socket close, preserves the local document/history and relies on native synchronization; healthy confirmed sockets are not interrupted. After five seconds of sustained unconfirmed native edits, both editors offer Reconnect & check with truthful status; ordinary saves cancel the offer. Focus recovery does not override deliberate user movement. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings); focused suites passed (14 tests, 38 assertions). Controlled real-socket tests covered suppressed confirmation, Document/Demo recovery, peer Undo/Redo, queued updates, failed authority checks, actual Member removal and keyboard focus; a direct no-access-failure follow-up passed 24 assertions at Demo 1024×768 and Document 768×1024. Original historical stall and cause were not reproduced. Temporary evidence: `/tmp/task040-evidence/` and `/tmp/task040-recovery-evidence/`. Synthetic Demo `01M64B617M6RK7PD3KT6M3P2ZW` and Document `01M64B618HSR7JP8DW2Q11HX01` retain synthetic Summary markers after cleanup failed to establish clearing; the synthetic peer has no remaining Project/Organization membership. Browser, proxy and server stopped. Live Doop, actual screen-reader output, broader natural outages, lifecycle races and full viewport/theme coverage remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 19d0f7da; six controlled manual recoveries, sampled Demo peer propagation/Undo/Redo, and denied reconnect passed. Failed authority preserved the marker and repeated pending Retry deduplicated in the sampled case. RA040-O1 clear timeout was reproduced as an empty-fill harness artifact; native keyboard clear persisted, while the original untraced cause remains uncertain. The historical persisted-but-unconfirmed stall, suppressed-confirmation/open-socket cases and broader keyboard/AT remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).


### TASK-041 — Improve search placeholder contrast
Priority/severity: Low. Findings/evidence: UX-041, E-572–E-583, B-PC-E001–B-PC-E004 and B-MPC-E001–B-MPC-E005. Affected surfaces: empty Project and Media Library search and potentially other shared Input consumers. User problem and requested change: visible placeholder guidance measures below 4.5:1 against its input background in five sampled themes. Adjust the shared theme-aware placeholder foreground and preserve the visible, programmatically associated field label.
Dependencies/decisions: the user approved higher-contrast theme-aware hint text while retaining labels. Evaluate the actual composited foreground on each input surface; avoid changing entered text, disabled treatment or focus indicators without separate review.
Acceptance criteria:
- [ ] Project and Media search placeholders measure at least 4.5:1 as normal text against their actual backgrounds in all six Internal presets at desktop and both tablet widths.
- [ ] Check shared Input consumers and light/dark surfaces, alpha compositing, focus/error states, entered values, explicit labels and keyboard/screen-reader behavior; record fresh evidence and retain visual hierarchy.
Implementation:
- [x] Change implemented; implementing agent: task016; included in the same commit as this record.
- [x] Relevant tests/checks completed; results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Shared enabled Input and Textarea placeholders use 75% theme foreground; disabled treatment remains unchanged. Coordinator reviewed task016 implementation. `bun run check` passed (chunk-size warnings); browser tests passed 2 tests/672 assertions. All 36 Project/Media measurements across six themes and 1280/768/1024 widths exceeded 4.5:1, ranging from 5.56:1 to 8.77:1 after compositing. Shared light/dark, error, readonly, disabled, entered-text and keyboard states passed; representative screenshots reviewed. Temporary local evidence: `/tmp/ossie-placeholder-evidence-sd6knJ/measurements.json`, `/tmp/task041-browser-final.log`. Actual screen-reader speech, other browser engines and live Doop comparison remain unverified. Independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD ffb4f51c; core search and actual readonly Textarea hints across six themes and three widths passed contrast checks (5.5511–8.7051:1); sampled readonly inputs, invalid labels and local keyboard also passed. Disabled controls, visible placeholder-error states, full keyboard/AT and other engines remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-042 — Defer the dependent Finish issue until a starting Screen exists
Priority/severity: Low. Findings/evidence: UX-042, A-EDR-E001–E014, A-DNF-E001–E014 and A-DFR-E001–E014. Affected surface: empty Demo Review & publish issue list. User problem and requested change: zero Screens produce two review issues that lead to the same empty Chapter. For that state, retain “The first Chapter needs a Screen to start the Demo.” and Review first Chapter, and defer “The Demo’s starting Screen needs a path to a Guide with a Finish destination.” until a start Screen exists.
Dependencies/decisions: the user approved showing the first-Screen issue before its dependent Finish-path issue while keeping publication blocked. This is an editorial judgment. Never weaken the Publish guard or suppress a genuine unreachable-Finish or other independent destination issue once a start Screen exists. Do not infer server-side authorization from the sampled UI.
Acceptance criteria:
- [ ] With a single empty Chapter and zero Screens, the review shows the first-Chapter issue and Review first Chapter, omits the dependent Finish-path issue, and does not offer publication.
- [ ] With a real starting Screen, a missing or unreachable Finish remains a blocking issue with a working Review Finish navigation action; a reachable Finish clears only the corresponding issue. Independently broken destinations remain visible and blocking as appropriate.
- [ ] Verify issue navigation, saved Draft state, desktop and both tablet widths, keyboard focus, screen-reader announcements, permission boundaries and failed/stale review states.
Implementation:
- [x] Change implemented; implementing agent: task016; included in the same commit as this record.
- [x] Relevant tests/checks completed; results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Publication readiness defers the dependent unreachable-Finish issue only when no starting Screen exists; missing-start and independent issues still block publication. Coordinator reviewed task016 implementation. `bun run check` passed (chunk-size warnings); focused suites passed 44 tests/398 assertions, native HTTP 14 tests/182 assertions including empty-Demo Publish 422 and unchanged Draft, and browser tests 3 tests/144 assertions across desktop/tablet widths, issue navigation, Finish states, retry, stale review and Member Publish 403. Temporary local logs: `/tmp/task042-check-final.log`, `/tmp/task042-browser.log`. Actual screen-reader speech and live Doop comparison remain unverified. Independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 08e4010e; sampled graph guards, combined repair, keyboard navigation, Member UI, removed-Member entry and failure/Retry passed. Actual AT and broader lifecycle/stale/failure cases remain unverified. One unexpected save API 503 remains unexplained; no save outcome was retained. RA042-SIB-01 records that editor guidance still lists both empty-Demo issues after repair navigation. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-043 — Make private preview ready focus consistent after Retry
Priority/severity: Low. Findings/evidence: UX-043, A-PFC-E001–E047 and B-UIR-E001–E037. Affected surface: private reviewed Document preview after appearance-read recovery and direct successful load. User problem and requested change: matched ready paths place the next Tab at different locations. Choose a consistent meaningful reader heading or landmark as the reader-ready focus target when the user has not already moved focus; do not override deliberate user focus.
Dependencies/decisions: the user approved a consistent meaningful focus target without overriding focus the user has moved. Retain named error and Retry, authorization and stale-review guards, accessible reader controls and Escape return to the review context. This is a focus-consistency judgment, not a confirmed trap or screen-reader failure.
Acceptance criteria:
- [ ] From both the text-only and screenshot-bearing reviewed Document fixtures, direct load and simulated appearance failure/Retry present a consistent, visible reader-ready focus target; Tab and Shift+Tab follow a predictable sequence.
- [ ] If a user moves focus while the response is pending, completion does not steal it; Escape returns to an appropriate review context and all reader actions remain keyboard reachable.
- [ ] Verify slow/fast success, repeated failure/Retry, denied access, desktop and both tablet widths, relevant themes and actual screen-reader announcements with fresh evidence.
Implementation:
- [x] Change implemented; implementing agent: task016; included in the same commit as this record.
- [x] Relevant tests/checks completed; results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Private reviewed readers hand off focus to the visible Document title after initial load or explicit Retry, unless the user moved focus; later automatic refreshes do not recenter. Coordinator reviewed task016 implementation. `bun run check` passed (chunk-size warnings); native browser tests passed 3 tests/242 assertions across text/screenshot fixtures, desktop/tablets and Pop/Midnight, loading regressions passed 3 tests/362 assertions, and appearance tests passed 9 tests/51 assertions. Browser cases covered repeated failures, keyboard order, deliberate focus moves, Escape, pending close and Member denial. Temporary local logs: `/tmp/task043-check-final.log`, `/tmp/task043-browser-final.log`. Actual screen-reader speech and live Doop comparison remain unverified. Independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 7c62a73e; matched direct/Retry focus in the remaining themes, sampled reader actions, pending close and Member-removal retirement passed. Timing traces observed title visibility about 33 ms before settled heading focus. Full sequential keyboard, multi-item actions, actual AT and broader failure/access races remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-044 — Keep Analytics date-picker affordances visible in each theme
Priority/severity: Low. Findings/evidence: UX-044, B-TAE-E001–E030. Affected surface: Project Analytics From and To date inputs. User problem and requested change: screenshots show clipped picker glyphs in three presets at 1024×768 and low visual prominence in Midnight Signal at both sampled widths. Give the shared date control enough inline space and theme-appropriate appearance.
Dependencies/decisions: the user approved sufficient space and theme-appropriate visibility for calendar icons. Preserve accessible names, editable dates, picker and keyboard behavior, and UTC cohort semantics; no measured contrast or functional failure has been established.
Acceptance criteria:
- [ ] Both date-picker glyphs are visible without clipping and distinguishable in all six Internal themes at 1024×768 and 768×1024 and relevant desktop and zoom sizes.
- [ ] Confirm date typing, picker, keyboard and screen-reader behavior and UTC filter semantics; check supported browsers and measured contrast against applicable requirements.
- [ ] Verify populated, zero-view, loading and failure states with fresh evidence.
Implementation:
- [x] Change implemented; implementing agent: task016; included in the same commit as this record.
- [x] Relevant tests/checks completed; results recorded below.
Independent re-audit:
- [ ] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Analytics filters wrap before native date controls become too narrow; shared date controls use the appropriate light/dark native appearance. Coordinator reviewed task016 implementation. `bun run check` passed (chunk-size warnings); focused tests passed 11 tests/114 assertions, and browser tests passed 2 tests/265 assertions across six themes and desktop/tablet widths plus 640×400. Visual glyph inspection, native ArrowUp, modeled UTC change binding, held 503/Retry and retained focus/value passed. Sampled solid-stroke contrast was 15.83:1 in Midnight and 20.52–21:1 in light themes. Temporary local evidence: `/tmp/task044-browser-final.log`, `/tmp/task044-check-final.log`, `/tmp/ossie-analytics-date-evidence-Y5ToPr/`. Automation could not reliably type dates; trusted typing, picker opening, native zoom, other engines, screen-reader speech, populated Links, fresh denial and live Doop remain unverified. Independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 4f6ddd27; isolated glyph solid-stroke contrast measured 15.83–21:1, trusted full-date typing and native picker opening passed in sampled cases. Picker selection did not change the value and remains unverified; genuine zoom and AT remain unverified. RA044-SIB-01 confirms initial 640px overlap; sampled keyboard scrolling/refocus exposed Apply, without proving all pointer or changed-cohort paths. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-045 — Describe initial collaboration connection accurately
Priority/severity: Low. Findings/evidence: UX-045, B-THC-E001–E013 and E-547–E549; LOAD-C-009. Affected surface: Demo editor initial collaboration waiting and failure feedback. User problem and requested change: a first pending connection is described as lost, with unsaved-change wording despite no edit. While initially pending use “Connecting to the shared Draft…”; for a failed initial attempt use “Couldn't connect to the shared Draft. Check your connection and try again.” with a named Retry.
Dependencies/decisions: the user approved distinguishing initial connection, initial failure and later connection loss. Retain the existing guarded Preview/Publish behavior and loading affordance until authorization and synchronization are confirmed; preserve truthful connection-loss and unconfirmed-local-change messages for applicable later states. Do not invent a fixed minimum loading delay or change access policy.
Acceptance criteria:
- [ ] With the first collaboration handshake held, the editor describes connecting and does not claim a prior loss or changes; guarded actions remain unavailable until ready.
- [ ] On initial failure, a named error and Retry are available; recovery reaches a confirmed editor without discarding local work. For a loss after an established connection, preserve accurate loss and unconfirmed-change feedback where applicable.
- [ ] Verify fast and held startup, repeated failure/Retry, established-connection loss with and without edits, desktop and both tablet widths, keyboard, screen-reader announcements and relevant themes.
Implementation:
- [x] Change implemented; implementing agent: task016; included in the same commit as this record.
- [x] Relevant tests/checks completed; results recorded below.
Independent re-audit:
- [ ] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Initial pending and failed collaboration use the approved connecting/error copy and named Retry; later connection loss distinguishes actual unconfirmed changes. Existing synchronization and access guards remain. Coordinator reviewed task016 implementation. `bun run check` passed (chunk-size warnings); focused tests passed 19 tests/60 assertions and native browser tests passed 3 tests/66 assertions, covering held startup at desktop/tablets, Pop/Midnight, repeated keyboard Retry, focus restoration, and later loss with and without real unconfirmed edits that subsequently saved. Temporary local evidence: `/tmp/task045-browser-final.log`, `/tmp/task045-check-final.log`, `/tmp/ossie-demo-connect-evidence-ZuXlA4/`. Actual screen-reader speech, live Doop, touch/zoom, fresh denial injection and full six-theme sweep remain unverified. Independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 7f7b8a2c; additional-theme startup, sampled repeated failure/recovery, later loss/edit recovery and actual Member denial passed. Full sequential keyboard, AT and broader lifecycle cases remain unverified. RA045F-O1 records one server 4003 diagnostic near a server close; retained browser closes did not include 4003 and the cause remains unisolated. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-046 — Clear an obsolete ownership proposal after refresh
Priority/severity: Low. Findings/evidence: UX-046, A-SOR-E001–E015. Affected surface: Project ownership transfer after a stale current-Owner conflict. User problem and requested change: after Review current Owner, the newly current Owner remains selected as Proposed Owner even though that person is absent from the eligible list. Clear or explicitly revalidate an ineligible selection against the refreshed state, and disable Continue until an eligible replacement is selected.
Dependencies/decisions: the user approved clearing an outdated selection and requiring an eligible choice. Preserve server-side Owner/revision/eligibility validation and the conflict recovery; the original test did not submit the obsolete proposal, so do not treat it as an established authorization failure.
Acceptance criteria:
- [ ] With A→D reviewed in one session and D made Owner in another, stale confirmation reports the conflict; after Review current Owner, D is not retained as a proposed Owner and Continue is disabled until an eligible candidate is chosen.
- [ ] Selecting an eligible candidate updates the review and can complete a valid transfer; a candidate who becomes ineligible is revalidated, and concurrent or stale requests remain rejected server-side.
- [ ] Verify same/different accounts, desktop and both tablet widths, keyboard/focus, screen-reader announcements and error/retry states.
Implementation:
- [x] Change implemented; implementing agent: task016; included in the same commit as this record.
- [x] Relevant tests/checks completed; results recorded below.
Independent re-audit:
- [ ] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Reviewing a changed Owner clears the old proposal and stale candidate page, focuses search and requires a fresh eligible choice; an unknown operation retains its original proposal until resolved. Coordinator reviewed task016 implementation. `bun run check` passed (chunk-size warnings); native browser tests passed 3 tests/98 assertions at desktop/tablet widths with actual 409 conflicts, same-account/different-Admin HTTP peers, held refresh, GET-only unknown recovery, ineligible candidate and Retry; server authority/concurrency tests passed 3 tests/79 assertions. Temporary local evidence: `/tmp/task046-browser-refined.log`, `/tmp/task046-check-final.log`, `/tmp/ossie-ownership-review-evidence-8Ab0CG/`. Peers used authenticated HTTP alongside one UI browser; actual screen-reader speech, live Doop, touch/zoom and theme sweep remain unverified. Independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD c88b8247; distinct same-account sessions, committed/uncommitted unknown-result checks and actual candidate removal passed at sampled widths. Actual AT and broader keyboard/authority/recovery cases remain unverified. RA046-O1 refined: Retry settled on the modal and next Tab reached search in all sampled widths; cause remains unisolated. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-047 — Remove the duplicate ownership-conflict warning
Priority/severity: Low. Findings/evidence: UX-047, A-SOR-E005 and A-SOR-E010–E015. Affected surface: stale Project ownership transfer confirmation. User problem and requested change: two adjacent alerts repeat the changed-Owner review instruction. REMOVE “The Project Owner changed. Review the current Owner before transferring.” on this conflict path; keep the detailed previous/current Owner message, review instruction and Review current Owner action.
Dependencies/decisions: the user approved retaining the detailed conflict warning and recovery action while removing the duplicate. Coordinate with TASK-046 on the same flow. Preserve server conflict validation, meaningful error announcement and recovery; this is a copy judgment, not a failed authorization check.
Acceptance criteria:
- [ ] A stale ownership confirmation shows one clear detailed previous/current Owner warning and Review current Owner without the generic duplicate; a new eligible selection can still be reviewed.
- [ ] Verify screen-reader conflict announcement and keyboard focus, plus ordinary/conflict/error states on desktop and both tablet widths.
Implementation:
- [x] Change implemented; implementing agent: task016; included in the same commit as this record.
- [x] Relevant tests/checks completed; results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Recognized changed-Owner conflicts retain the detailed previous/current Owner alert and recovery action without the generic duplicate; other errors and server checks remain. Coordinator reviewed task016 implementation. `bun run check` passed (chunk-size warnings); native browser tests passed 3 tests/119 assertions at desktop/tablet widths, including one detailed alert, Tab/Enter recovery, visible focus and other error/recovery flows. Temporary local evidence: `/tmp/task047-browser.log`, `/tmp/task047-check-final.log`, `/tmp/ossie-ownership-review-evidence-6PSFiJ/`. Actual screen-reader speech, live Doop, touch/zoom and theme sweep remain unverified. Independent re-audit remains outstanding. Independent re-audit: FAILED on HEAD 7f891c56 for modal focus continuity. RA047F-O1 reproduced BODY focus outside the open dialog through pending and for 898–933 ms after the alert in nine 409/422/404 cases; cause unisolated. Conflict copy, server guards and subsequent sampled Tab recovery passed. Actual AT and broader authority cases remain unverified. RA047F-SIB-01 records post-403 roster focus/message observations. See re-audit.md and fresh evidence. Status: OPEN (FAILED).

### TASK-048 — Explain stale actions rejected after authority changes
Priority/severity: Low. Findings/evidence: UX-048, A-SMA-E001–E011 and A-SSA-E001–E011. Affected surfaces: Project Members Add confirmation and Project Settings save after an authority change. User problem and requested change: the sampled one-second result after a 403 showed only the read-only roster, with no visible explanation. Keep or present a persistent contextual error, for example “Couldn't add this member. Check your Project permissions and try again.”, without suggesting the member was added. For the Settings save, use a contextual result such as “Couldn't save Project settings. Check your Project permissions and try again.” without implying the unsaved proposal was saved.
Dependencies/decisions: the user approved a clear contextual message for rejected actions while preserving permission checks. Preserve current authorization and deny the stale Add; do not assume all 403s share one cause. A transient earlier message or announcement was not ruled out by the original sample.
Acceptance criteria:
- [ ] D reviews Add C while Owner, loses ownership, then submits: the request remains denied, C remains absent and an understandable result persists until it can be perceived or dismissed.
- [ ] D prepares a Settings proposal while Owner, loses ownership and submits: the request remains denied, original fields remain saved and an understandable result explains the proposal was not saved. Valid Owner addition and Settings save remain successful; other denial and network-error causes remain truthful and distinguishable as appropriate.
- [ ] Verify focus return, keyboard and actual screen-reader announcements at desktop and both tablet widths, including fast and delayed responses.
Implementation:
- [x] Change implemented; implementing agent: task016; included in the same commit as this record.
- [x] Relevant tests/checks completed; results recorded below.
Independent re-audit:
- [ ] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Confirmed read-only Members receive a persistent contextual Add rejection and focus handoff; Settings reconciles read access, preserves the proposal and shows saved values with a contextual rejection. Other denial and uncertain-write paths remain distinct; the new read has cancellation and a deadline. Coordinator reviewed task016 implementation. `bun run check` passed (chunk-size warnings); focused tests passed 12 tests/75 assertions. Add passed all three widths; after correcting a browser-session fixture issue, targeted Settings/control tests passed 2 tests/57 assertions covering all three widths, delayed responses, valid actions, distinct 403 and 503 recovery. Temporary local evidence: `/tmp/task048-browser.log`, `/tmp/task048-browser-targeted.log`, `/tmp/task048-check-final.log`. Actual screen-reader speech, live Doop, deadline/unmount and restored-role UI sequences, full access-loss/lifecycle variants, touch/zoom/themes remain unverified. Independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD d345c871; original actor relationship, persistent Add/Settings rejection messages and sampled keyboard passed across all six width/timing cases. RA048F-O1 records two later Add-entry timeouts with cause unisolated; wider denial/network cases did not execute. Full keyboard/AT remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-049 — Explain public Demo screenshot loading
Priority/severity: Low. Findings/evidence: UX-049, B-LOAD-002, B-DSL-E001–E012. Affected surface: public Demo reader Screen screenshot and Follow Guide action. User problem and requested change: during a successful metadata hold, unlabeled neutral bars accompany a disabled Guide. Display “Loading screenshot…” while the screenshot is pending and preserve the named status and guarded action; replace the placeholder when the actual image is ready without an artificial delay.
Dependencies/decisions: the user approved visible screenshot-loading guidance and keeping the Guide disabled until ready. Do not weaken authorization or promise success; distinguish image metadata and byte loading from an actual failure. Keep Skip/navigation available where otherwise valid. Use a neutral theme-token placeholder within the available screenshot region, static under reduced motion; do not guess the eventual aspect ratio or prepopulate image content. Investigate and minimize disruptive layout movement, without assuming still-image differences measure a live shift.
Acceptance criteria:
- [ ] At desktop and both tablet widths, an anonymous reader sees concise screenshot-loading guidance during controlled slow metadata and image-byte responses; Follow Guide remains unavailable until its actual prerequisites are satisfied and becomes usable when ready.
- [ ] Fast loads do not incur a mandatory delay; failed or unavailable images show accurate, actionable feedback and any retry does not create duplicate actions. Skip and Chapter navigation retain their correct behavior.
- [ ] Verify keyboard focus, one meaningful status announcement using actual assistive technology, relevant themes, and a static reduced-motion alternative; compare pending/ready placement with dynamic evidence and no forced focus movement.
Implementation:
- [x] Change implemented; implementing agent: task016; included in the same commit as this record.
- [x] Relevant tests/checks completed; results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: A single visible status spans public screenshot metadata and byte loading; static neutral placeholders reserve the saved frame, and instruction space remains reserved to reduce navigation movement. Readiness, failure and navigation guards remain. Coordinator reviewed task016 implementation. `bun run check` passed (chunk-size warnings); focused tests passed 27 tests/269 assertions. Four anonymous phase cases across bounded runs covered desktop/tablets, Pop/Midnight and reduced motion; frame/navigation positions remained fixed, Skip focus remained and recorded image-phase shifts were zero. Failure/Retry/revocation passed. Temporary local evidence: `/tmp/task049-check-final.log`, `/tmp/ossie-public-image-evidence-H2d3Hg/`, `/tmp/ossie-public-image-evidence-mZntc1/`. Actual Chapter option selection, screen-reader speech, crop/GIF/extreme ratios and broader themes/browsers remain unverified. Independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD 6d6f66e0; additional-theme fast loads, sampled metadata/byte failure and Retry, Chapter navigation, Link revocation and exact Draft/publication/image integrity passed. Actual AT, complete keyboard, repeated failure and broader media/revocation variants remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-050 — Make entry mode-switch keyboard focus visible
Priority/severity: Medium. Findings/evidence: UX-050, A-ZEF-E001–E009, A-ZEN-E001–E036, A-NZF-E001–E009 and A-NSF-E001–E009. Affected surface: anonymous signup Sign in and sign-in Create account header controls and any shared focus treatment placed on the same purple background. User problem and requested change: the focused and unfocused control was pixel-identical in the 200% tablet-sized samples and in the 100% portrait sample, while a 100% landscape control had visible focus; the sibling Create account switch showed the same 100% portrait treatment. Supply a distinct, contrasting focus-visible indicator that remains visible against the header while preserving labels and activation.
Dependencies/decisions: the user approved a contrasting focus indicator on the header. Inspect the shared focus convention and affected backgrounds; do not assume every control is broken or remove keyboard outlines globally. Preserve existing navigation and focus order.
Acceptance criteria:
- [ ] In fresh anonymous sessions, Tab and Shift+Tab visibly identify Sign in on signup and Create account after switching to sign-in, against the header at 100% and 200% browser zoom on desktop and both tablet-sized outputs; the focused treatment is distinguishable from the unfocused state and is not clipped.
- [ ] Enter activates each mode switch, and return/navigation and subsequent form focus remain usable; pointer operation and non-focused styling remain correct.
- [ ] Check relevant entry backgrounds, supported themes where applicable, keyboard and actual screen-reader behavior; verify sibling header controls using the same focus style without altering permission behavior.
Implementation:
- [x] Change implemented; included in the same commit as this checklist update.
- [x] Relevant checks completed; scoped results recorded below.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: accent entry surfaces use the semantic foreground color for the existing focus ring; global focus styling and control behavior remain unchanged. GPT-6.1 Sol implementation reviewed by coordinator. `bun run check` passed (Vite size warnings). Fresh anonymous browser checks passed 87 exact-size keyboard/navigation assertions at 1440×1000, 1024×768 and 768×1024 with native 100%/200% zoom; 12 focused/unfocused mode-switch pairs differed, with sampled ring contrast at least 5.008:1 and no clipping. Six settled token previews passed; one immediate Midnight Signal sample failed before a later settled repeat, with cause unknown. Temporary evidence: `/tmp/task050-evidence/`; no fixture or account mutations, browser and server stopped. Live Doop, actual screen-reader speech, forced colors and other browser engines remain unverified; independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD cefafeb2; genuine native 100%/200% focus appearance and activation passed across three physical outputs, with sampled ring contrast 5.01–5.21:1. Actual screen-reader speech and remaining reverse-Tab/history/forced-color variants remain unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-051 — Display nonzero small export sizes accurately
Priority/severity: Low. Findings/evidence: UX-051, B-MDO-E001–E015. Affected surface: Document export ready file-size display. User problem and requested change: nonempty ZIPs of approximately 4.3 KiB are labeled `0.00 MB`. Use an appropriate unit and precision so a nonzero file is distinguishable from an empty file; retain clear, consistent unit labels.
Dependencies/decisions: the user approved an appropriate nonzero unit and accurate zero-byte display. Inspect existing shared size formatting and coordinate with TASK-018 without changing export contents, access checks or download behavior. Do not infer data loss or impose a minimum file size.
Acceptance criteria:
- [ ] A nonempty small Markdown ZIP displays a nonzero, understandable size at desktop and both tablet widths; a true zero-byte file remains accurately represented.
- [ ] Verify byte values around display and unit boundaries, larger sizes, and other affected export formats; rounding and unit labels remain consistent and do not imply a nonzero file is empty.
- [ ] Download, format options and accessible ready-state information remain usable; compare keyboard and actual screen-reader output where the size is announced.
Implementation:
- [x] Change implemented; implementing agent: task016; included in the same commit as this record.
- [x] Relevant tests/checks completed; results recorded below.
Independent re-audit:
- [ ] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes: Export file sizes use exact bytes below 1 KiB and rounded binary units above, including accurate 0 B; Media configured-limit formatting is unchanged. Coordinator reviewed task016 implementation. `bun run check` passed (chunk-size warnings); focused tests passed 37 tests/167 assertions and native browser test passed 1 test/39 assertions, including actual Markdown (1878 B → 1.8 KiB), HTML and PDF downloads, desktop/tablet visibility, accessibility-tree text and keyboard order. Temporary local evidence: `/tmp/task051-check-final.log`, `/tmp/task051-browser.log`, `/tmp/ossie-share-evidence-121-rOCJfo/`. Actual screen-reader speech and live Doop remain unverified. Manual scrolling to details partly clipped the dialog title; baseline was not compared. Independent re-audit remains outstanding. Independent re-audit: PARTIAL on HEAD bea94956; actual export bytes/options and pointer-scroll size reachability passed, including native 200% zoom. Seven keyboard-scroll cases remain incomplete; RA051F-O1 records one first-cycle outside-dialog focus observation with cause unisolated. Zero-byte ready output is unsupported by the current artifact contract; actual AT remains unverified. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

### TASK-052 — Allow valid card-only Demo duplication reviews
Priority/severity: Medium. Findings/evidence: UX-052, C-DDR-E001–E017, C-WDR-E001–E012 and A-WRR-E001–E005. Affected surface: saved Demo duplication review and shared validation. User problem and requested change: a saved Demo containing a Finish Screen but no media receives a valid review response, yet the UI rejects it and disables duplication. Allow valid card-only zero-media reviews without weakening validation of source identity, authority or actual media references.
Dependencies/decisions: the user approved valid card-only Demo duplication while retaining referenced-image, source and permission checks. Inspect the shared review and server copy contract for Screen types, media counts and missing originals; preserve stale-source, permission, idempotency and uncertain-result recovery safeguards. Other card combinations and server duplication were not established by this audit.
Acceptance criteria:
- [ ] An Owner reviews and duplicates a saved Demo with a Finish card and no media through the UI; the separate Draft preserves the card and source remains unchanged in scoped reads.
- [ ] Empty, Welcome-only and mixed card/image Demos review and copy when valid; an actually unavailable referenced original produces truthful, actionable failure rather than silently copying incomplete content.
- [ ] Unauthorized and stale reviews remain rejected, duplicate-operation recovery stays safe, and existing image-bearing Demo duplication continues to work.
- [ ] Verify desktop and both tablet widths, relevant themes, keyboard and focus behavior, and actual assistive-technology feedback.
Implementation:
- [x] Change implemented; commit(s) and implementing agent recorded.
- [x] Relevant tests/checks completed; commands and results recorded.
Independent re-audit:
- [x] Original reproduction repeated against the implemented build.
- [ ] Acceptance criteria and affected regression cases verified with fresh evidence.
Implementation notes/commit(s): `3a75f37f`, Codex, 2026-10-29. Shared review validation now accepts zero-media Demo cards, including Welcome actions. Regression test first failed on the original validator; focused shared/controller/source/route/validation suite passes (34 tests, 414 assertions). `bun test packages/shared/src/draft-duplication.test.ts` also passes (10 tests, 147 assertions). `bun run check` passes (workspace typechecks and portal/extension production builds; Vite chunk-size warnings remain). The 34-test command was `bun test packages/shared/src/content-duplication.test.ts apps/portal/src/content-duplication-controller.test.ts apps/portal/server/content-duplication-source.test.ts apps/portal/server/content-duplication-validation.test.ts apps/portal/server/content-duplication-routes.test.ts`. Exact scope/version/digest/count checks remain; server copy still enumerates and verifies actual originals. This is an implementation only: successful browser copies, source preservation, missing-original server behavior, desktop/tablet/theme/focus and actual assistive-technology acceptance still require fresh re-audit. No independent verification boxes checked. Independent re-audit: PARTIAL on HEAD fb84e296; sampled copies, stale-source refresh, unknown-result recovery, outsider denial at all widths and desktop Member loss passed. Missing-original denial preserved content and exact restoration enabled repaired copies at all widths; RA052N-O2 records generic UI guidance and a saved-source-change message despite unchanged Draft pins. RA052N-O1 records a prior frozen operation on restored Member entry; tablet Member loss and actual AT remain unverified. RA052F-O1 confirms a controlled cold-room 503 with unchanged source and connected-room success; causes of historical 503s remain unproven. See re-audit.md and fresh evidence. Status: OPEN (PARTIAL).

## Implementation investigation notes — 2026-10-29

TASK-040: Read-only investigation found that explicit Retry runs the HTTP authority check and `provider.connect()` (`apps/portal/src/useDraftCollaboration.ts:949`). Pinned Hocuspocus 4.7 websocket connect returns early when already Connected, so this cannot restart an apparently connected stalled handshake. This is a plausible recovery limitation, **not the established cause** of the historical failure. Before fixing, trace socket open/close/status, synchronized events, outstanding updates, authority-check ordering and scoped persisted revision. Preserve Y.Doc, local proposals and Undo; HTTP success alone must not establish synchronized/saved state. No code change or verification claim for TASK-040.
