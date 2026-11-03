# Screen inventory and acceptance matrix

This inventory connects product specs to **Doop design frames**. A frame is a static visual contract, not an implementation claim. Every area needs realistic content and separate states where the composition changes. Desktop reference: 1280×800; narrow: 390×844; extension popup: 380×600 and 320×568. At 200% zoom, the same flow must remain usable.

## Shared state set

Capture True Redaction confirmation, created-but-unselected, unknown/exact Check,
and confirmed rejection now have eight root-inspected420/320 references in
[the design index](design-reference.md#capture-true-redaction-references--slice111).
Both widths retain visible actions, original branding and upload-retention copy.
These remain static targets; mounted review and installed capture acceptance are
tracked separately in [plan111](../plans/111-capture-true-redaction.md).

For each collection or route, check: populated, true empty, filtered empty, loading, fetch error/retry, permission denied, and narrow. Populated collections must show search, result range, and pagination; long search results and pickers require a virtualized implementation as defined in [collection navigation](collection-navigation.md). For every form: pristine, focused, invalid, pending, success, server/network error, and narrow. For every destructive action: entry, confirmation with named target/consequence, pending, failure, and completion. For editor: blank, populated, selected item, add, reorder, media edit, unsaved/save failed, history, preview, publish validation, and narrow. For public surfaces: available, expired, revoked, unavailable, and embed error. Use visible labels and specific synthetic data. Remove decorative eyebrow text from wireframes; put context in useful headings, breadcrumbs, and status.

## Map

| Area | Screens and key interactions | States and viewport emphasis |
| --- | --- | --- |
| Component atlas | Buttons, inputs/textarea, validation summary, select open/options, combobox search, radio, checkbox, switch, upload, date/time, menu, dialog/sheet, toast/banner, skeleton/progress, table, tabs, stepper | Desktop and narrow; default/focus/invalid/disabled/loading/open/selected/destructive; six-theme comparison |
| Entry | Sign up, sign in, create Organization, accept copied invitation, unavailable invite | Desktop/narrow; first-run, field errors, bad credentials, duplicate account, pending, offline |
| Shell | Organization switcher, Project context, nav drawer, account menu, global page loading | Desktop/narrow; multiple Organizations, no Projects, permission removed |
| Organization | Overview with Project and recent-activity summary, members, invitation link create/copy/revoke, role change, settings, separate internal and publication theme/font preview | Desktop/narrow; overview empty/populated/loading/error/permission; search and paginated members; appearance preview/saving/saved/failure; pending and destructive |
| Projects | Searchable, paginated Project library; create; Project overview/home; members, add, ownership transfer, settings, 30-day Delete/Restore | Desktop/narrow; overview empty/populated/loading/error/permission; Project list filtered empty and next page; destructive. Archive is deferred. |
| Media | Library grid/list, detail and usages, upload/select from library, capture asset, rename/alt, protected delete | Desktop/narrow; empty/populated/upload progress/retry/invalid type/permission/referenced asset |
| Documents | Library, blank editor, populated editor with outline, add block menu, step inspector, image annotation, history, preview, publish validation, reader | Desktop/narrow; save pending/failure, missing media, permission, delete confirmation; reader scroll/slides and unavailable |
| Demos | Library, blank editor, chapter rail, selected screen stage, hotspot inspector, CTA action, reorder, history, preview, publish validation, guided playback | Desktop/narrow; capture failure, broken destination, save failure, permission, delete; reader completion/unavailable |
| Distribution | Publish, link create, links list/detail, Share tabs, embed configurator and test, export, link revoke | Desktop/narrow; no links, link ready, expiry/revoked, export progress/error, permission |
| Analytics | Project overview, content summary, per-link views, step progress/funnel, completion | Desktop/narrow; no views, ingestion delay, loading/error, revoked link history, restricted detail. There is no tracking toggle or CSV export. Dwell, CTA, and session list frames are future concepts. |
| Extension | Add/verify/sign in to one instance at a time; sign out then connect another; Organization/Project selection, popup and side-panel ready/recording/paused/recovery/confirmed capture | 380/320 popup and side panel; no instance, disconnected, no eligible Project, restricted tab, denied host access, immediate server capture with unconfirmed local recovery; Pause/Resume button and shortcut |
| Self-host setup | Documented deployment recipe and private configuration checks | No initial operator UI, backup/restore interface, or signing-key readiness page. Existing operator frames are historical proposals. |

## Required flow proofs

1. **First run:** sign up → create Organization → empty Projects → create Project → empty Documents/Demos/Media.
2. **Organization collaboration:** Admin creates copied invitation → new user accepts after sign-in/up → appears in member list → Project Owner adds member → permission change/removal states.
3. **Document:** capture in extension → saved screenshots appear in Media Library → create/edit blocks → direct annotate → audit event → draft preview → publish → create link → public reader → link analytics → revoke.
4. **Demo:** capture or upload screenshots → chapter/screen ordering → place hotspot/CTA on stage → inspector destination/appearance → preview → publish → share/embed → guided completion → per-link analytics.
5. **Safety and resilience:** invalid form, offline/error, stale save, restricted tab, revoked link, referenced media deletion, and destructive confirmation.
6. **Extension connection and capture:** verify one instance → sign in → choose Project → capture each click to that instance → Pause/Resume with button or shortcut → recover only unconfirmed actions after restart → sign out before connecting another instance.

## Doop review discipline

Use the live canvas as reference, not its historical frame count. Update frames that still match the specification and add new frames for uncovered states. Mark superseded frames as historical so an implementation agent does not build from them. The earlier text-wordmark/cream-only guidance is superseded by the octopus and six themes. Each new or significant edited frame must be screenshot-reviewed for fit, spacing, hierarchy, contrast, alignment, realism, and original branding. Maintain an index of frame IDs and coverage in `docs/design-reference.md` as groups are completed. Do not claim full coverage until the frame inventory has been checked against this table.


## Current Demo Chapter deletion references

[Slice056 reference IDs](design-reference.md#reviewed-ordinary-demo-chapter-deletion--slice056) cover populated/empty Chapter confirmation, exact Check-only unknown, peer stale review and last-Chapter blocked states at desktop/narrow widths. Root inspected all ten actual renders before implementation. [Plan056](../plans/056-demo-chapter-deletion.md) records shipped full-unit retention, two-account runtime/proof evidence and unverified coverage; static frames do not establish permission, persistence or accessibility behavior. Broader Demo playback/Publication flows in the map remain design targets.


## Captured Guide position states — slice057

These current-scope references were all rendered and personally inspected. They show point movement on retained screenshots, percentage review, native save status and stale proposals; broader Overlay controls remain future targets.

| State | Desktop frame | Narrow frame |
| --- | --- | --- |
| Selected Guide | `6YZ81VjLiV` | `FXNH_2zEI2` |
| Portrait keyboard movement | `L3wedcCz7X` | `HPi9F-Fwj9` |
| Invalid coordinate | `fExM1WmtSE` | `FN7jLf8wVK` |
| Offline applied position | `JroOVTrjr_` | `NTnrYZy1bM` |
| Peer-stale numeric proposal | `FIhI0lXT8L` | `F9Yev0jpHk` |

Actual rebuilt desktop/narrow validation fields align without horizontal overflow. Runtime retains existing presence/Contents controls and full labels, so its height differs from static compositions. [Plan057](../plans/057-demo-guide-position.md) records browser gestures, keyboard focus, peer review, offline recovery, private clearing and verification limits.

## Guide destination states — slice058

| State | Desktop | Narrow |
| --- | --- | --- |
| Specific Screen | `WdEc2ZDwQb` | `rFmBqsnNmg` |
| Empty/unavailable Chapter | `AkwDKkssMk` | `KfyJKxAMXu` |
| Invalid URL | `sOZI_xN9Qk` | `eHpfv0TBC5` |
| Stale proposal | `GN5rhqRCWA` | `v8J2lWczca` |
| Offline proposal | `UAYE1Pxoi5` | `JjHBMUWCZ0` |
| Unknown outcome | `D6f2SpExw1` | `Oszum1vxwH` |

All12 actual renders inspected. Rebuilt desktop/narrow runtime preserves named saved/proposed destinations, shared controls, inline invalid treatment and GET-only unknown recovery. The desktop inspector uses one radio column when needed for readable labels; narrow uses two. Existing full labels/point controls and presence/Contents require more scrolling than static frames. [Plan058](../plans/058-demo-guide-destinations.md) records actual browser acceptance, proof and limits.


## Guide body states — slice059

| State | Desktop | Narrow |
|---|---|---|
| Populated | `dH6kyamfmM` | `o0QToq8iKz` |
| Optional empty | `KquRjG_Ipm` | `NeVojfFzv5` |
| Invalid proposal | `fmIq_9sloY` | `pH6IQMtmu8` |
| Offline | `jv2yS0VOVd` | `AqiBhcpVFD` |

All eight actual renders inspected. [Plan059](../plans/059-demo-guide-bodies.md) records real desktop/narrow autosave, Unicode, peer-safe Undo, validation and offline acceptance. Compact static position/destination summaries are expanded controls at runtime and require vertical scrolling. The oversized static excerpt is a visual state reference; runtime oversized validation uses an injected local proposal beyond ordinary maxLength input. New Guide creation, appearance and playback remain targets.


## Guide creation states — slice060

| State | Desktop | Narrow |
| --- | --- | --- |
| Local placement | `tjbnSUmxSd` | `-50XZg8Sby` |
| Ready review | `ak_ckfwwS_` | `pZvgCf1q_x` |
| Stale order | `80JHHhgkLP` | `6iGHHBNLGn` |
| Unknown result | `denktnCAsK` | `ow_Pwmm3ZS` |

All eight actual renders inspected before implementation. [Plan060](../plans/060-demo-guide-creation.md) records real desktop/narrow pointer/keyboard placement and review, required validation, peer-stale order, maximum-title wrapping, explicit reconnect review, same-identity creation Undo/Redo and narrow GET-only unknown recovery. Runtime retains full labels, existing presence/Contents and controls, requiring more vertical scrolling than compact static compositions. Captured Guide deletion, appearance and playback remain targets.


## Guide deletion states — slice061

| State | Desktop | Narrow |
| --- | --- | --- |
| Full populated review | `17RXDYVi5i` | `_7_rg31u9P` |
| Optional empty body | `JvDIAlup_N` | `t8xQ-J4iws` |
| Pending/unknown outcome | `O1tcdtZynY` | `cRumI2gwIu` |
| Peer-stale full review | `PrcLK4Odra` | `dV7bHMSUY-` |

All eight actual renders personally inspected before UI implementation. [Plan061](../plans/061-demo-guide-deletion.md) records actual desktop/narrow captured and managed deletion, full payload retention, stale/reconnect fresh review, locked unknown outcome and GET-only recovery, selection/focus and actor Undo/Redo. Runtime preserves full labels, body and existing navigation repair lists, with shared vertical scrolling and narrow bottom-sheet layout; compact static compositions require less scrolling. Scoped desktop/narrow dialog axe reports0 violations/0 incomplete. Appearance, other Overlay kinds and playback remain targets.


## Guide appearance states — slice062

| State | Desktop | Narrow |
| --- | --- | --- |
| Populated instruction | `uLGXIeaHmg` | `3JU2Mh5lWC` |
| Optional empty body | `ctSvACcFyK` | `JQAc3NIyD4` |
| Peer-stale proposal | `L81TgHZ_Vc` | `SJMnFgXos3` |
| Offline retained proposal | `hokBEopjtj` | `U1mCPCnVF9` |

Root personally inspected all eight actual Doop renders before UI integration. [Plan062](../plans/062-demo-guide-appearance.md) records real two-account saved placement/pointer effects, field-independent peer preservation, overlapping review, first-offline proposal/reconnect, private access clearing and creation/deletion/native history composition. Runtime retains the complete inspector and navigation repair details, requiring vertical scrolling. Fit explanations render below the stage; long narrow instructions use a keyboard-scrollable viewport to clear the selected point. Final default stage and controls each pass scoped desktop/narrow axe with0 violations/0 incomplete. Populated scrolled text was also inspected manually; no automated contrast result is claimed for text clipped outside the viewport. Other Overlay kinds and Preview/playback/history/Restore remain subsequent work.


## Whole-Demo Restore states — slice065

| State | Desktop | Narrow |
| --- | --- | --- |
| Canonical-equal ready comparison | `gxWztuz-rO` | `z2eYzDBNIz` |
| Protected media blocked | `kgnEm49ZAI` | `7N3oDkUMzz` |
| Confirmed receipt with newer current Draft | `MeAw633c0e` | `iOA2PX-VeC` |
| Private access cleared | `0ZexNejLju` | `C94pyi4HM0` |

Root personally inspected all eight actual renders at1280×800/390×844. These new frozen adaptations preserve existing Restore modal/sheet anatomy, original octopus, named current/requested states and unchanged-Publication boundary. Fit, spacing, hierarchy, contrast, alignment, realistic synthetic labels and brand pass visual inspection; this is not an accessibility audit. Ready generation1/revision254 and success255/256 are illustrative design data. Runtime retains full field comparisons and media location labels, so long sheets scroll. [Plan065](../plans/065-demo-draft-restore.md) records accepted implementation and live confirmation, recovery, peer-stale and access-clearing evidence. The media blocker uses a clearly identified simulated successful review response; real original verification and atomic rejection are covered by server tests. Static frames do not prove generation replacement, recovery or permissions.


## Historical Demo playback references — slice066

| State | Desktop | Narrow |
| --- | --- | --- |
| Selected historical playback | `mhs6fNtoOU` | `jdSZ-hqSlj` |
| Historical media unavailable | `w9nJoeq5Ef` | `pe6NfHSD2P` |
| No starting Screen | `XuzdJ0jii-` | `ShkRvwoa4s` |
| Private access cleared | `5hQ5YkLRU-` | `0ktr5oRsXW` |

Root personally inspected all eight actual1280×800/390×844 renders before historical UI integration. Named saved actor/time/generation/revision remains separate from newer current Draft; missing media retains text with saved geometry explicitly unverified, and no replacement screenshot. Original octopus, readable hierarchy, spacing, contrast, aligned edges and reachable44px controls fit both widths. Static generation1/revision254 versus current3/260 and screenshot-like Product team HTML are illustrative. [Plan066](../plans/066-demo-historical-playback.md) records accepted private playback and independent live desktop/narrow verification. Actual image/metadata failure probes alter only local delivery, and real authentication loss clears private state through the existing account-entry shell. The frames remain static references; the plan records scoped accessibility results, a transient contrast finding and unverified zoom/theme/touch coverage.


## Demo Screen duplication references — slice067

| State | Desktop | Narrow |
| --- | --- | --- |
| Ready full-payload and named-gap review | `jPXmLiJrW9` | `MqRXEtggFr` |
| Unknown outcome with exact Check | `Bc1sLqROOR` | `R6PDrCTJSo` |
| Stale source and gap with separate comparisons | `9qanKOTNw9` | `mGwyYP_qZR` |
| Confirmed independent copy selected | `FyGWlE8Wu5` | `65c5F080Uv` |

Root personally inspected all eight actual 1280×800/390×844 renders. These frozen adaptations preserve the original octopus, shared review/control anatomy and unchanged source frames. Review names the destination Chapter and adjacent gap, retains full padded Screen/Guide text, normalized points, destinations and nondefault appearance, and states the shared original-image boundary. The confirmed target keeps source and copy independently present; explicit self-Screen destinations remap to the copy and Next follows the new sequence. Unknown recovery keeps repeat duplication and dismissal disabled; stale review separates the complete originally reviewed and current source payloads and gaps.

Fit, spacing, hierarchy, contrast, alignment, realistic synthetic content and brand were visually inspected; this is not an accessibility audit. Narrow static comparisons use compact 9–10px reference text to fit the artboard. Runtime must retain readable shared typography, full separate comparisons, scrolling and reachable 44px controls. Sample padded strings and screenshot-like Product team HTML are illustrative. [Plan067](../plans/067-demo-screen-duplication.md) records accepted local implementation and its actual desktop/narrow verification limits. These are static design targets, never runtime proof of duplication, source independence, recovery or history.

## Existing Document capture references — slice088

Four root-inspected adaptations cover existing destination ready at380×600/320×568 and fresh Finish review at420×800/320×844. Exact IDs are indexed in [design-reference](design-reference.md#existing-document-capture-destination--slice088). Both widths name same-Project Content, Section and exact insertion gap, retain the original brand and avoid claims of insertion before confirmation. Static visual fit passes; runtime destination authority, insertion, Undo, loading/empty/failure/recovery and accessibility remain unverified.

Four further root-inspected popup adaptations cover initial loading and read failure at380×600/320×568. Both withhold unverified destination facts and disable Start; failure provides Retry without silently selecting a fallback or treating an unchecked collection as empty. The current total is eight static existing-Document references. Eligible empty, option panels, stale/unavailable/unknown and actual runtime/accessibility remain required.

Four further root-inspected popup adaptations cover confirmed eligible empty and literal-search no-match at380×600/320×568. Successful zero eligible and zero query matches within a nonempty collection stay distinct. Explicit New Document/Clear search actions do not enable Start or invent target facts. Fit and seven visual criteria pass, with original branding and separate shared empty art. The current total is twelve static existing-Document references; option panels, stale/unavailable/unknown, Demo states and actual runtime/accessibility remain required.

Stale Finish review: `D9Sb5K-5Bg`/`vZZknTwJx8`; unknown Finish outcome: `ni1qayW-Bn`/`IfrNKYXz8p`, at420×800/320×844. Root personally inspected all four actual renders. Stale labels the previous reviewed destination and offers explicit fresh checking. Unknown distinguishes confirmed capture Steps from unconfirmed insertion, checks the same attempt and disables Add/Back/Close. Seven visual criteria pass. Sixteen static existing-Document references are now indexed; populated option panels, access-unavailable states, Demo variants and runtime/accessibility remain separate work. Manifest: `/tmp/ossie-existing-document-capture-recovery-states-088/manifest.json`.

Populated Section options: `P7VECd1Cnn`/`GuNwvHU9Sm`; exact-position options: `h3TXQf7v-g`/`eAARx69SzW`, at380×600/320×568. Root personally inspected all four and reinspected the corrected position pair. Every one of the seven example gaps is available in a bounded scroll panel; first three and an explicit scroll hint are visible. Selected/keyboard-active states stay distinct, and Start remains disabled until explicit current gap review. Twenty static existing-Document references are now indexed. Seven visual criteria pass; actual keyboard/runtime, access-unavailable and Demo variants remain incomplete. Manifest: `/tmp/ossie-existing-document-capture-options-088/manifest.json`.

## Whole Content lifecycle references — slice087

Twenty-two root-inspected desktop/narrow renders cover both-kind Delete confirmation, Delete unknown, deleted/restorable library, retained-Content Restore confirmation, Restore unknown, recovery deadline ended, initial loading/read failure, stale Delete and confirmed Restore. Frame IDs and timeline are indexed in [design-reference](design-reference.md#whole-content-lifecycle--slice087) and [state notes](doop-screen-map.md#whole-content-lifecycle-references--slice087). Both widths retain the original brand, named exact title field, immediate private/public unavailability,30-day boundary and independently expired/revoked Links. Unknown states block repeat mutation/dismissal; ended recovery disables Restore without erasure claims. Loading/failure withhold unverified private metadata; stale Delete retains the typed proposal for explicit fresh review. Additional Demo/Restore-specific failure/stale variants remain incomplete. These static targets do not prove implementation or accessibility.

Six further root-inspected Content lifecycle references complete pending Delete `Q62bKzmYPQ`/`Ckh8wN6i5s`, pending Restore `YFtGcl9eXr`/`6CW1d2sdhs` and initial management-unavailable `fY0HQhfuoa`/`2XK5r6LwLO`. Pending snapshots disable repeat/dismissal and preserve the named source without claiming success. Management denial shows generic facts only; no prior title/counts remain. All seven visual criteria pass across these new desktop/narrow renders; the current total is twenty-eight static references, separate from runtime acceptance.

Four further root-inspected renders cover deleted-library true empty `ABMYKuNJAx`/`C7ziPaiSC5` and literal no-match `9mtgexx5Tz`/`1QpVjK-zyy`. The confirmed empty collection and zero matches among two retained deleted items stay distinct. Search characters are literal; clearing search only restores visibility, with no Restore grant. Truthful ranges, disabled pagination, separate SVG artwork and original branding fit both widths. All seven visual criteria pass; the current total is thirty-two static references. Deleted-library runtime, measured contrast and accessibility remain unverified.

Four further root-inspected Restore renders cover initial read failure `bZ_RbB8ZUi`/`TVQe3s0aOH` and stale review `KSeW6zTga9`/`LP_7Bsw6fR`. Failure withholds unverified title/deadline/counts and offers Retry. Stale retains explicitly labeled previous proposal facts; these neither confirm latest state nor grant Restore. Fresh review sends no mutation. Root corrected wording that wrongly assumed every conflict changed the lifecycle, then reinspected both corrected renders. Fit, spacing, hierarchy, visual contrast, alignment, realistic named data and original branding pass. Current total: thirty-six static references. Demo-specific failure/stale variants and measured accessibility remain incomplete; no runtime acceptance follows. Manifest: `/tmp/ossie-content-lifecycle-restore-failure-stale-manifest.json`.

Four further root-inspected Demo Delete renders cover initial read failure `NvI7aX3kp5`/`ZuKsexhZTL` and stale proposal `V37487BSuY`/`f7BE3gytFA`. Failure withholds private details and offers Retry. Stale preserves the literal typed confirmation without treating previous facts as current eligibility; explicit fresh review sends no deletion. Root corrected the stale heading to “Review deletion again” and reinspected both updated screenshots. Fit, spacing, hierarchy, visual contrast, alignment, realistic named data and original branding pass. Current total: forty static lifecycle references. Demo Restore failure/stale variants and measured accessibility remain incomplete. Manifest: `/tmp/ossie-content-lifecycle-demo-delete-failure-stale-manifest.json`. Static targets do not establish runtime or mutation acceptance.


Four further root-inspected Demo Restore renders cover initial read failure `9RaTda9qOl`/`4-IF7w7w2A` and stale review `dOgSuEpGPo`/`ucT5LomxBk`. Failure withholds unverified private facts and offers Retry. Stale labels “Invite a teammate” and the31October2026 UTC deadline as previously reviewed facts, requires explicit current review and sends no automatic restoration. Fit, spacing, hierarchy, visual contrast, alignment, realistic named data and original branding pass at both widths. Current total: forty-four static lifecycle references. These complete the specified Demo failure/stale pairs; measured accessibility and runtime acceptance remain separate. Manifest: `/tmp/ossie-content-lifecycle-demo-restore-failure-stale-manifest.json`.


## Existing Demo capture Finish references — slice088

| State | Wide | Narrow | Reference behavior |
| --- | --- | --- | --- |
| Fresh original destination | `fvc6fBNwQy` ·420×800 | `Nfz54PwA4v` ·320×844 | Named Content and Chapter; exact gap after Screen2 and before Screen3; four confirmed captured Screens remain separate from insertion. |
| Stale original destination | `gLngPc4IBC` ·420×800 | `k07zBBm7Z7` ·320×844 | Previous snapshot explicitly labeled; current availability unknown; explicit recheck with no Add action. |

Root inspected all four actual Doop renders and settled retained PNGs. Fit, spacing, hierarchy, visual contrast, alignment, realistic names and original octopus branding pass. Transient serif screenshot exports are excluded. Static references establish no server authority, insertion, Guide navigation or Undo behavior. Retained HTML/PNG hashes: `/tmp/ossie-existing-demo-capture-finish-088/manifest.json`. Demo chooser, empty, failed-read and unknown-outcome references remain separate work. The mounted read card follows the named destination/gap and recheck anatomy; it clears unavailable private details and keeps Add disabled until existing insertion is implemented. Native synthetic component checks are recorded in [plan088](../plans/088-existing-draft-capture.md).


Document destination selection now has mounted read-only component evidence: native synthetic browser checks exercise scoped search, windowed Content rows, Section/exact-gap option pages, explicit checked review and expired/stale/denied clearing at380/320. The matching ready/loading/failed/empty/no-match and open Section/position frames above were inspected; current shared controls supply selected/keyboard-active anatomy and a fixed dialog title/footer around scrolling choices. Existing Start stays unavailable pending atomic insertion, unlike the final design target. Six scoped chooser theme audits report no violations/incomplete results. Full synthetic dialog audit retains one unresolved BaseUI focus-guard check; manual Tab stays in the modal.160 logical reflow passes and is not native200% zoom proof. Production extension, SQL and Demo chooser acceptance remain required. Exact scripts/artifacts and qualifications are in [plan088](../plans/088-existing-draft-capture.md).


## Existing Demo capture destination references — slice088

| State | Regular380×600 | Narrow320×568 | Target |
| --- | --- | --- | --- |
| Checked destination ready | `1A8mY65YmD` | `fY5GwaG5JD` | Same-Project Demo, named Chapter and exact gap, explicit checked status. Enabled Start is the final design target. |
| Chapter options open | `RvrLRVTIrb` | `BsMJTtKxo-` | Populated and empty Chapters, Screen counts, distinct selected/keyboard-active markers and bounded pages. |
| Exact position options open | `TCeI-CL0-y` | `RvflihIXEg` | All five gaps around four Screens in a bounded scroll panel, native Screen ordinals/titles, no default selection. |

Root inspected all six actual Doop renders and corrected retained PNGs at original detail. Fit, spacing, hierarchy, visual contrast, alignment, realistic names and original octopus branding pass. Earlier serif exports are excluded; named fonts retain explicit sans fallbacks without a computed-font assertion. HTML/PNG hashes and dimensions match `/tmp/ossie-existing-demo-capture-start-088/manifest.json`. These are static targets: mounted existing Start remains disabled pending atomic insertion, and no server authority, Guide navigation or Undo behavior is established. Loading, failed-read, confirmed-empty and literal no-match pairs and native acceptance remain underway. See [plan088](../plans/088-existing-draft-capture.md).


### Demo destination loading, failure and empty references

| State | Regular380×600 | Narrow320×568 | Target |
| --- | --- | --- | --- |
| Initial destination loading | `VYVesOfmW1` | `S_7FwXqfgi` | Known connection only, bounded loading placeholder, no checked Content/Chapter/gap or invented counts. |
| Failed destination read | `sgzzM-lBGt` | `lHt19jYtJE` | Persistent Retry, unchecked choices and disabled Start; failure never becomes confirmed empty. |
| Confirmed eligible-empty | `0TWXOeXKL-` | `EpYP2CSa-o` | Checked zero eligible Demos, separate Demo screen SVG, explicit Choose New Demo and disabled Start. |
| Confirmed literal no-match | `JIGEM8UNRx` | `aCJwvGbt0D` | Retained literal query, zero matches among three eligible Demos, Clear search and no invented destination. |

Root personally inspected all eight actual corrected renders. Both widths pass fit, spacing, hierarchy, visual contrast, alignment, realistic names and original octopus branding. These complete fourteen static Demo Start references; measured runtime acceptance is separate. The mounted shared chooser uses the same distinctions with shared server-scoped search/windowing and a scrolling dialog. Existing Start remains disabled pending atomic insertion; final-target enabled Start in the ready frame is not shipped admission. [Plan088](../plans/088-existing-draft-capture.md) records exact synthetic native evidence, scoped accessibility and production/database limits.

### Document block duplication

Reviewed source, exact destination gap, confirmed independent copy, pending, unknown/status recovery, changed-source/gap and definite-rejection states have dedicated desktop/narrow references in [the design index](design-reference.md#document-block-duplication-references). All twelve actual renders were inspected. [Plan094](../plans/094-document-block-duplication.md) records local Duplicate controls, bounded actual PostgreSQL acceptance and composed browser source/gap/recovery/focus/theme checks. Image failure retains annotation text; Retry success, real failed-media authority, full editor/live browser, zoom/touch and purge coverage remain explicit limitations.


## Step source-link editor — slice095

| State | Desktop | Narrow |
| --- | --- | --- |
| Populated | `gASbZph2hj` | `nGvP4uiRcz` |
| Empty | `YP_twSblGl` | `yTIcw9mUtl` |
| Invalid proposal | `Kd_ENQ5HeA` | `-o7qMx_rjV` |
| Peer source changed | `A9vmIOjlkn` | `BOod_8Ywuc` |

Root inspected all eight actual renders before implementation. They preserve the
original selected-Step frames and specify Current Draft source, retained local
input, explicit Apply/Clear, inline invalid treatment and explicit peer review.
Final HTML/PNG hashes and dimensions:
`/tmp/ossie-step-source-design-095/manifest.json`. The local selected-Step control
now uses shared primitives. Composed native control desktop/narrow, keyboard
and six-theme checks pass with limitations recorded in plan095. Actual full-editor
desktop/390/320 inspection and two-account live provider/durable source save checks
now pass, including peer review and corrected reconnect write readiness. Actual
screenshot pixels, native touch/zoom and deployment remain unverified.
[Plan095](../plans/095-document-step-source-url.md) records exact evidence,
the retained failed fixture, temporary approval-review capacity failure and
completed owned-resource teardown.

## Demo Crop review references — slice070

| State | Desktop1280×800 | Narrow390×844 |
| --- | --- | --- |
| Candidate source/result | `X9zYkaGAJ6` | `4WgEIKysP6` |
| Original media failure | `ecEeV34s7w` | `oyJIdwMGdn` |
| Stale peer source | `uFEsYJo6vh` | `jIw3OisQcB` |

Root personally screenshot-reviewed all six actual frames. Fit, spacing, hierarchy,
visual contrast, alignment, realistic content and original octopus branding pass
composition review. Fixed title/actions surround scrolling comparisons at narrow
width. Source1440×900 and result crop432/90/864/675 share identical SVG content
and explicit clipping. Candidate handles and precise fallback remain separate;
excluded Guide point is retained with correction required before Publish. Failure
has Retry without substitute pixels; stale retains the previous candidate and
requires explicit current review. Rectangle consequences remain neutral/pending.
Existing frames are preserved. These references establish static targets only;
[plan070](../plans/070-demo-screen-crop.md) records controller evidence and remaining
controls, runtime keyboard/drag, browser, player, themes and device acceptance.


## Empty-Step one-screenshot capture — slice160

The proposed portal preparation Dialog names the original saved empty Step;
the extension offers one explicit screenshot, saved confirmation with return to
review, unknown-outcome Check before Retry, and unavailable-target retirement.
Desktop/narrow frames and root inspection are indexed in
[design-reference](design-reference.md#empty-step-one-screenshot-capture--slice160).
The final attachment remains the existing031 explicit alt/purpose review and
Attach operation. Static references do not establish shipped one-shot behavior;
[plan160](../plans/160-empty-step-screenshot-capture.md) records remaining work.

## Markdown body review — 2026-11-04

Check literal source, mixed heading levels and normal paragraphs, selected-word
formatting, keyboard entry, plain-text paste, rendered blur, source reopening,
blank bodies, save/reopen, and narrow wrapping/table scrolling across Document
Step/Text/Tip/Alert and shared Demo bodies. Existing editor Doop frames predate
this interaction. The local Doop service on port4300 was unavailable during this
change, so no new frame comparison or design-canvas acceptance is claimed.

Verified in the live development app: Document Text, Step, Tip and Alert bodies,
mixed Markdown paste, selected-word Bold and Undo, source reopening, saved Draft
preview, and a new Markdown-native Text insertion with confirmed saved status.
The real Demo card dialog was checked for source entry and rendered blur;
persisted Demo cards and Guide flows were not manually verified end to end.
Mounted Chromium checks cover source/preview and Dialog/Guide focus at desktop
and390px. Legacy bodies convert on first edit; concurrent first conversion of
the same legacy development body is not supported by this change. New bodies
start in Markdown and have a two-peer first-typing convergence regression test.
