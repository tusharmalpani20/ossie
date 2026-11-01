# Ossie re-audit: findings and retest handoff

This is a documentation synthesis of retained evidence, not a new browser run or a product diagnosis. Status reflects the re-audit as of 1 November 2026; consult the current re-audit for later changes. The current re-audit summary records **14 FAILED, 35 PARTIAL, 3 VERIFIED**. Only VERIFIED closes a task. Entries below cover every FAILED task and confirmed sibling observations separately. Suggested directions are investigation/fix guidance, not asserted root causes, regressions or universal failures. Existing positive criterion evidence is retained.

**Local-only evidence limitation:** every linked report/artifact is in ignored `storage/audits/` on this workspace. These relative links will not work in another repository checkout or external tracker without separately retaining and safely sharing sanitized artifacts. Review each report's manifest, exact fixture/role, injected-vs-real response, served hashes and cleanup receipts. Do not publish bearer slugs, invitation codes, credentials or unredacted browser captures. This handoff contains no such values.

Sources: [current re-audit](re-audit.md), [acceptance checklist](implementation-checklist.md). Reports distinguish checkout HEAD from served-byte identity; no embedded build-time commit provenance is established. Installed-extension testing is excluded. Actual screen-reader speech and other-engine coverage must not be inferred from DOM/keyboard checks.

## Fourteen FAILED tasks

### TASK-005 / RA005N-O1 — FAILED

- **Observed:** Owner, 1440×1000: after real A→B screenshot replacement (following controlled chosen-image503/Retry) and native Done, focused Replace screenshot moves below the viewport and stays there for roughly one second. Native Tab/reverse Tab exposes it; replacement itself persists correctly.
- **Expected/scope:** TASK-005 C2: replacement, return to editor and focus remain usable.
- **Direction:** Review return focus together with post-attachment layout settlement; keep the returned control visible without changing saved-image semantics.
- **Retest:** Repeat the exact recovery/replacement/Done sequence, focused window, no input through 0/300ms/1s/3s; record target identity, geometry and paint, then independent native first keys. Include ordinary replacement, both tablets, themes and exact original/replacement integrity.
- **Evidence:** [local report](../../../storage/audits/2026-11-01-ossie-re-audit/task-005-focused-20261101T0210Z/report.md); raw traces/findings and manifests are beside it.

### TASK-007 / RA007N-O1 — FAILED

- **Observed:** Document and Demo History actor-filter popups show Showing 0–0 of 0, Page 1 of 1 and page-size/navigation controls for no matches, at 1440,1024,768 widths.
- **Expected/scope:** C4 explicitly preserves the popup hide-pagination convention while main collections retain zero-result controls.
- **Direction:** Apply the established popup zero-total rendering convention to the actor picker; avoid altering main-collection pagination.
- **Retest:** Native no-match/clear in both History actor popups at three widths; verify pager absent only at zero and populated pagination/search/actor filtering still work. Recheck main Projects/Invitations zero controls and chosen size.
- **Evidence:** [local report](../../../storage/audits/2026-11-01-ossie-re-audit/task-007-focused-20261101T0230Z/report.md); raw traces/findings and manifests are beside it.

### TASK-011 / RA011N-O1 — FAILED

- **Observed:** Owner (Organization Member/Project Owner) and direct Member, three widths: native History creation-detail Back returns a ready four-row Document list with BODY focus through one second. Demo comparison returns focus to its visible history heading.
- **Expected/scope:** C2 accessible reading order/navigation and shared focus-return guidance; return should retain a meaningful visible History position. No unique row target is imposed here.
- **Direction:** Review Document detail→list focus lifecycle and readiness, using the successful Demo behavior as a comparison rather than assuming a shared cause.
- **Retest:** Native End→Enter creation detail, wait loaded time, Back; focused window and passive 0/300ms/1s/3s plus independent first Tab/Shift+Tab, both roles/kinds/widths. Preserve filters, rows, actor/time and Draft pins.
- **Evidence:** [local report](../../../storage/audits/2026-11-01-ossie-re-audit/task-011-focused-20261101T0350Z/report.md); raw traces/findings and manifests are beside it.

### TASK-013 / RA013F-O1 — FAILED

- **Observed:** Anonymous two-Step Scroll reader, Pop,1024×768,reduced motion: long first prose Step/short second Step. Native Next focuses Step2, but progress/current/status revert to Step1, Previous stays disabled and Next still targets Step2. A fresh diagnostic reproduces it; 119/120 frames report value1 after a transient2.
- **Expected/scope:** C2 actual progress continues updating correctly, with keyboard and reduced-motion behavior preserved.
- **Direction:** Reconcile explicit navigation destination with selected-step/progress calculation for unequal-height Scroll Steps; investigate rather than assume geometry is the cause.
- **Retest:** Use the exact retained long-first/short-second fixture and native Next/Contents Step2; assert focused Step, current marker, native progress2/max2, status and Previous agree after settling. Extend normal/reduced, themes, widths and reader/embed; do not replace with equal-height Steps.
- **Evidence:** [local report](../../../storage/audits/2026-10-31-ossie-re-audit/task-013-followup-20261031T1500Z/report.md); raw traces/findings and manifests are beside it.

### TASK-023 / RA023S-O2 — FAILED

- **Observed:** Document/Demo Link creation form, three widths: trusted Escape from native expiry-date focus closes form; focused document remains BODY through3s. First Tab starts at shell home/navigation. Duplicate-field behavior and forward date focus paint pass.
- **Expected/scope:** C2 keyboard behavior plus component-atlas Dialog focus return. Original publication row has unmounted, so no specific replacement invoker is asserted.
- **Direction:** Provide an intentional connected, visible return destination for this chooser→form dismissal path.
- **Retest:** Repeat actual duplicate409→native date traversal→Escape, no input 0/300ms/1s/3s, exact returned identity/paint then independent first keys, both kinds/widths. Verify correction/create/error association and existing Links unchanged; mask/revoke all bearer data.
- **Evidence:** [local report](../../../storage/audits/2026-11-01-ossie-re-audit/task-023-native-focus-20261101T1730Z/report.md); raw traces/findings and manifests are beside it.

### TASK-027 / RA027M-O1 — FAILED

- **Observed:** Owner390×844 actual Guide inspector sheet: reverse Tab reaches three real background stage targets while Dialog stays open, 77–82ms after trusted keys and ~2.9–3.1s after opening. Two guard-SPAN samples are excluded. Member640×800 comparison stays contained.
- **Expected/scope:** C2 keyboard behavior and actual small-sheet Dialog focus containment. Wider nonmodal ASIDE inspector rules are distinct.
- **Direction:** Inspect small-sheet focus management and nested stage/list interaction without assuming role or width explains the difference.
- **Retest:** Fresh enabled-control inventory, full forward/reverse cycles at390/640 and adjacent breakpoint, both roles; retain trusted events/RAF and exact ancestry. Verify Escape/backdrop/Cancel and pending Apply: closing details must not be assumed to cancel a dispatched write; assert exact destination-only eventual commit and no duplicate/reopen.
- **Evidence:** [local report](../../../storage/audits/2026-11-01-ossie-re-audit/task-027-small-modal-20261101T2310Z/report.md); raw traces/findings and manifests are beside it.

### TASK-030 / RA030S-O2 — FAILED

- **Observed:** Owner two-Screen/one-Guide Demo: native End focuses correct final outline action, entirely below viewport through3s at1280×800 and1024×768. One native PageDown exposes it. 1440 passes; portrait obstruction remains observation. Search Escape return passes eight focused-window cycles.
- **Expected/scope:** C3 Home/End navigation must leave focus visible. A focus-visible CSS match alone does not expose an offscreen target.
- **Direction:** Coordinate roving End navigation with the actual scroll/clip container and final layout.
- **Retest:** Exact six-action outline, focused window, native Home/End; passive geometry/paint through3s at four widths, then native recovery/Enter where safe. Recheck once-per-action forward/reverse stops and Contents/picker/Search consumers; retain portrait hit-element evidence before classifying obstruction.
- **Evidence:** [local report](../../../storage/audits/2026-11-01-ossie-re-audit/task-030-search-settled-20261101T2030Z/report.md); raw traces/findings and manifests are beside it.

### TASK-031 / RA031N-O1 — FAILED

- **Observed:** Invitation status Check: held actual authorized200 disables all dialog actions and leaves BODY. In1024×768 diagnostic, native Tab reaches an off-root guard that persists after resolution, then BODY and real background shell/member controls while status dialog stays open. Ready/revoked/used statuses remain accurate.
- **Expected/scope:** C3 keyboard/focus behavior and Dialog containment throughout pending/resolved states.
- **Direction:** Keep a valid in-dialog focus position through disabling/re-enabling actions and preserve containment across Check.
- **Retest:** Hold real status GET, native Check, passive timed focus, Tab while held, release then full forward/reverse inventory with trusted events. Cover Ready/revoked/used at desktop/tablets; actual expiry only via supported bounded flow. No invitation secret retention or Copy activation.
- **Evidence:** [local report](../../../storage/audits/2026-11-01-ossie-re-audit/task-031-focused-20261101T1010Z/report.md); raw traces/findings and manifests are beside it.

### TASK-034 / RA034R-O1 — FAILED

- **Observed:** After a real invitation revocation with a controlled lost acknowledgment, focus stays on BODY outside the open revocation dialog for three seconds in both uncertain and resolved states at desktop and both tablet widths. Tab or Shift+Tab returns to a visible dialog control; the revocation and status check remain correct.
- **Expected/scope:** C2 requires focus to remain usable during mutation recovery, and the shared Dialog requires focus containment.
- **Direction:** Maintain a visible in-dialog focus position when the submitted action is disabled or replaced, while respecting a user-chosen focus destination.
- **Retest:** Repeat six width/direction cases with timed focus and independent first keys; verify one revocation, read-only status recovery and no resubmission. Recheck actual announcements separately.
- **Evidence:** [local report](../../../storage/audits/2026-11-01-ossie-re-audit/task-034-revoke-focus-20261102T0510Z/report.md); raw traces and findings are beside it.

### TASK-035 / RA035F-O1 — FAILED

- **Observed:** During held successful saved-Demo read, user deliberately focuses persistent Search this project. After release, all eight normal/reduced cases at1440/1024/768/390 transfer focus to H1, although Search remains connected. Document Back comparison preserves chosen focus in eight cases.
- **Expected/scope:** Explicit no-forced-focus requirement and C2 ready-transition focus preservation.
- **Direction:** Make ready-state orientation respect an existing user-chosen connected control; investigate the transition without asserting a proven runtime source cause.
- **Retest:** Hold actual success, choose Search using native loop, verify persistence for600ms, release without other input, trace ready focus and exact node identity through3s. Compare Document, fast/held, normal/reduced, four widths, themes/roles and denial/Retry.
- **Evidence:** [local report](../../../storage/audits/2026-10-31-ossie-re-audit/task-035-followup-20261031T1850Z/report.md); raw traces/findings and manifests are beside it.

### TASK-047 / RA047F-O1 — FAILED

- **Observed:** Nine open ownership-modal traces at three widths: real stale409, controlled noncommitting422, actual removed-candidate404. Native Transfer starts focused; pending and alert-bearing states leave BODY outside dialog through ~0.9s after first alert. Later key cycles recover inside; one detailed conflict alert and server guards pass.
- **Expected/scope:** C2 keyboard focus/error behavior and Dialog trap/return across pending/conflict/error.
- **Direction:** Maintain a meaningful in-dialog focus position as the submitting control changes availability and error content mounts.
- **Retest:** Repeat all three response classes with exact delivered status/source, passive pending→alert trace through3s, then independent first keys/full modal inventory. Recheck one alert, eligible recovery, real authority-loss403 and unchanged ownership on rejection; do not equate controlled422 with a server rule.
- **Evidence:** [local report](../../../storage/audits/2026-10-31-ossie-re-audit/task-047-followup-20261031T2050Z/report.md); raw traces/findings and manifests are beside it.

### TASK-048 / RA048N-O1 — FAILED

- **Observed:** Original actor relationships recreated. Five of six Add-review entries (Enter/pointer×1440/1024/768) permit focus on real background roster inputs/actions while dialog stays open:46/60 key samples. Portrait pointer comparison passes. Historical entry timeout does not reproduce.
- **Expected/scope:** C3 keyboard/focus and Dialog containment; rejection explanations and authorization must remain truthful.
- **Direction:** Inspect containment from initial Add review through candidate readiness, preserving working recovery and access checks.
- **Retest:** Real eligible candidate; native Enter and pointer entries, fresh inventory/full forward/reverse traversal with window focus and timed event ancestry at all widths. Recheck actual ownership-loss403/C absent, complete read-loss404 retirement and unknown-result GET-only recovery. Preserve historical Settings page-error uncertainty: later narrow reconciliation replay passed; no universal persistence defect inferred.
- **Evidence:** [local report](../../../storage/audits/2026-11-01-ossie-re-audit/task-048-focused-20261101T1250Z/report.md); raw traces/findings and manifests are beside it.

### TASK-049 / RA049P-O1 — FAILED

- **Observed:** For a wide screenshot with a Guide, real image-byte completion inserts fit guidance and shifts Skip by 28–57 px. At three widths under normal and reduced motion, a trusted click at the stationary pointer position originally over Skip hits a non-action container in all six cases; re-aiming succeeds in all six. No wrong action or data loss occurred.
- **Expected/scope:** Investigate and minimize disruptive loading movement while keeping Skip available. The finding is the demonstrated missed activation, not a zero-shift requirement.
- **Direction:** Evaluate reserving or reflowing the caption and action region while retaining truthful fit guidance, immediate image readiness and the actual screenshot dimensions.
- **Retest:** Repeat the held-byte stationary-pointer and re-aim paths at all three widths and both motion settings. Recheck metadata holds, varied images, keyboard focus, navigation, source integrity and actual screen-reader announcements.
- **Evidence:** [local report](../../../storage/audits/2026-11-01-ossie-re-audit/task-049-pointer-20261102T1450Z/report.md); raw traces and finding are beside it.

### TASK-051 / RA051S-O1 — FAILED

- **Observed:** Native Enter on Download Markdown ZIP completes valid2019-byte files, but Share stays open with BODY/no visible focus at300ms/1s/3s in all six100%/genuine200% desktop/tablet cells. Tab recovers Done. Download remains present/enabled; no file loss.
- **Expected/scope:** C3 usable download/options and accessible ready-state keyboard continuity.
- **Direction:** Preserve or deliberately restore an in-dialog visible keyboard position across download-access check and native download dispatch.
- **Retest:** Independent native completion subscription (no serialized queued wait), focused Download→Enter, event/RAF/timed focus and first keys at both zooms/three widths. Verify bytes/CRC/payload and Draft/source pins, option states, permission recheck, other formats and actual AT. Do not fabricate a zero-byte ready artifact.
- **Evidence:** [local report](../../../storage/audits/2026-11-01-ossie-re-audit/task-051-settled-20261101T1710Z/report.md); raw traces/findings and manifests are beside it.

## Confirmed sibling findings and observations

These do not change their parent PARTIAL task into FAILED. Their policy and scope distinctions remain explicit.

### TASK-025 / RA025D-SIB-01 — confirmed sibling failure; TASK-025 remains PARTIAL

- **Observed:** Owner maximum-length Document/Demo collection rows: Delete review→native Cancel focuses collection H1 wholly above actual viewport through3s in all16 native200%/four-width/independent-key cycles. Keys recover visible controls; no Delete confirmation or saved changes.
- **Expected/scope:** Shared Dialog return/visible-focus guidance, separate from the primary TASK-025 tall-row action reachability criterion that passed. A specific Delete invoker is not required.
- **Direction:** Ensure the chosen return fallback is visible after cancellation/reload; preserve exact content.
- **Retest:** Same max-title/summary rows, native200% verified by CSS viewport/DPR, focus window and native Cancel; passive 0/300ms/1s/3s geometry/paint and independent first keys. Both kinds/four widths; blank confirmation and zero deletion/duplication; compare100%.
- **Evidence:** [local report](../../../storage/audits/2026-11-01-ossie-re-audit/task-025-delete-focus-20261101T2150Z/report.md); raw traces/findings and manifests are beside it.

### TASK-029 / RA029-SIB-01 and RA029N-SIB-01 — confirmed residual sibling display; PARTIAL

- **Observed:** CTA, expanded Highlight and Text-note X/Y display55.00000000000001 for saved normalized0.55 at three widths. Text-note review repeats noise. Thirty native Saves preserve exact expected rectangles and final reset geometry; no coordinate drift is established.
- **Expected/scope:** Original approved Guide concise-percent intent motivates sibling inspection; this is separately scoped display work, not a proven Guide regression or storage defect.
- **Direction:** Apply a deliberate concise display policy to sibling numeric/review surfaces while preserving numeric input precision and stored geometry.
- **Retest:** Open all three actual numeric forms, expand Highlight details, check55 and fractional/boundary inputs. Native Save/reload and read/cancel at three widths; exact full projection/revision expectations, unchanged source and final DOM geometry; keyboard labels/steps. Do not round stored coordinates merely to hide display noise.
- **Evidence:** [local report](../../../storage/audits/2026-11-01-ossie-re-audit/task-029-focused-20261101T0930Z/report.md); raw traces/findings and manifests are beside it.

### TASK-041 / RA041S-SIB-01 (extends RA041N-SIB-01) — confirmed sibling failure; PARTIAL

- **Observed:** Held real201 create responses across six themes×three widths: disabled Title Input/Summary Textarea are correctly skipped, but108 native Tab samples leave still-open create Dialog;72 reach genuine shell controls. All18 creations retain expected data.
- **Expected/scope:** Shared Dialog containment. This is not a placeholder/error contrast failure; disabled contrast thresholds are not newly imposed.
- **Direction:** Keep modal focus contained when all form actions become disabled during pending create.
- **Retest:** Real owned create, hold successful receipt, verify disabled semantics, then native forward/reverse inventory and passive focus while held/released across widths/themes. Retain exact one creation and saved fields, no background activation; assess actual AT separately.
- **Evidence:** [local report](../../../storage/audits/2026-11-01-ossie-re-audit/task-041-states-20261101T1810Z/report.md); raw traces/findings and manifests are beside it.

### TASK-042 / RA042-SIB-01 — confirmed guidance observation; PARTIAL

- **Observed:** Empty first Chapter/zero Screens: publication review correctly shows only first-start issue and blocks Publish, but native editor repair destination also shows dependent no-reachable-Finish guidance at all three widths.
- **Expected/scope:** Approved primary review avoids dependent Finish issue until a start exists; applying equivalent prioritization to the editor is a separate copy/scope decision.
- **Direction:** Assess whether editor guidance should follow the same blocker prioritization; no graph-guard failure or mandatory new editor requirement is asserted.
- **Retest:** Supported empty Chapter→review→repair at three widths; compare exact editor/review text. Add real start, then unreachable/reachable Finish and independent broken CTA; verify only appropriate issue changes, blocked publication and exact Draft revisions. Unexpected historical save503 lacks body/post-DB oracle and needs independent reproduction before defect classification.
- **Evidence:** [local report](../../../storage/audits/2026-10-31-ossie-re-audit/task-042-followup-20261031T2000Z/report.md); raw traces/findings and manifests are beside it.

### TASK-043 / RA043A-O1 — confirmed sibling visibility issue; PARTIAL

- **Observed:** In sampled private Scroll previews at desktop and landscape widths, native Tab focused Next while all but about 6 px of the 44 px button, including its label, remained below the viewport for three seconds. Page Down exposed it and activation reached the named Step.
- **Expected/scope:** Keep keyboard focus and the action it identifies visible; reader-ready focus and destination activation passed separately.
- **Direction:** Inspect reader-frame scrolling when focus reaches navigation and ensure the focused label remains visible without overriding user focus.
- **Retest:** Recreate the text/three-Step fixture and native route; measure focused-node geometry and paint at 0/300 ms/1 s/3 s, then test Page Down, Tab/Shift+Tab and activation at desktop/tablet widths.
- **Evidence:** [local report](../../../storage/audits/2026-11-01-ossie-re-audit/task-043-next-visibility-20261102T0950Z/report.md); raw traces and finding are beside it.

### TASK-044 / RA044-SIB-01 — confirmed initial overlap, recoverable observation; PARTIAL

- **Observed:** Fresh640×400 entry in all six themes: Apply lies geometrically inside viewport but fixed Documents navigation covers its center before screenshot/focus scrolling. Native pointer wheel exposes it; pointer Apply then successfully changes exact Oct29–30 cohort in all themes.
- **Expected/scope:** Reachable date-filter Apply/navigation layout. Evidence establishes initial obstruction, not permanent inaccessibility or failed cohort updates.
- **Direction:** Assess short-height filter/navigation spacing and scroll affordance while retaining working native recovery.
- **Retest:** Fresh route before capture-induced scrolling: record exact occluding element/rect/paint; recover via native pointer and keyboard, change both dates and Apply, verify actual UTC query/data and unchanged filters. Include640×400 plus native200% equivalents; preserve picker-driver uncertainty separately.
- **Evidence:** [local report](../../../storage/audits/2026-11-01-ossie-re-audit/task-044-focused-20261101T1230Z/report.md); raw traces/findings and manifests are beside it.

### TASK-052 / RA052J-O1 — missing-original wording assessment; PARTIAL

- **Observed:** A real missing-original rejection returned a specific server error while the saved Draft revision and digest remained unchanged. The UI also said the saved source changed; a genuinely changed Draft produced the same UI guidance.
- **Scope:** The acceptance requires a truthful, actionable failure. It does not explicitly require cause-specific copy. Because “source” might include original-media availability, the wording is recorded as ambiguous rather than a confirmed failure; the generic guidance does direct the user to review the original media.
- **Direction:** Consider neutral wording for an unclassified conflict and reserve “saved source changed” for a verified Draft conflict. The client currently maps write-time 409 responses to stale without retaining their body; this is an implementation observation, not a proven fix.
- **Retest:** Compare a real missing original with a separately changed Draft, verify rejected copies leave the saved source unchanged, and confirm the displayed guidance remains truthful and actionable for each case.
- **Evidence:** [local paired report](../../../storage/audits/2026-11-01-ossie-re-audit/task-052-session-journal-20261101T2330Z/report.md).

## Gaps and observations that are not promoted to defects

RA047F-SIB-01 authority retirement, TASK-016/014/015/021/026 nonmodal BODY/reset/reconciliation observations, and other PARTIAL rows need policy-specific assessment rather than an invented required focus target. In particular, TASK-016 now demonstrates visible native first-key continuation after sustained BODY and a supported sole-Admin model boundary; it does not prove universal empty-roster impossibility. Read the latest linked report before choosing a follow-up.

RA023S-O1 reverse tablet native-date paint, TASK-030 portrait center obstruction, TASK-044 pointer-only native picker selection, and historical unexplained503/4003 observations retain their stated oracle/driver/timing gaps. Neither controlled responses nor independent denial probes establish a backend bypass, natural outage, exact last DB value or cause. TASK-048's earlier Settings page-error replacement was not reproduced in the later narrow recovery sequence; it remains bounded historical evidence, not a newly confirmed general persistence defect. The synthetic empty-fill artifact from TASK-040 is not a product defect.

No browser, fixture, clipboard or product action was run for this synthesis. Assess which sibling observations warrant a separate product decision before implementation. The remaining PARTIAL tasks and their evidence gaps are listed individually in the [re-audit](re-audit.md).
