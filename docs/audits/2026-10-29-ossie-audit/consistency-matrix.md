# Consistency matrix (working)

| Pattern | Observed surfaces | Recommendation | Evidence / limits |
|---|---|---|---|
| Selected Sort | Organization overview truncates “Recently updated”; Projects library displays it in full | Make selected values legible; wrap toolbar as necessary | E-006, E-007, E-010; desktop default theme only; UX-002 |
| Cancel / primary | Profile places Save changes then Cancel; Create Project places Cancel then Create Project | Cancel precedes primary where side by side; preserve focus order | E-008, E-009; desktop screenshots; UX-003 |
| Entry fields and primary buttons | Signup and sign-in use similar field/button anatomy | Retain pattern | E-001, E-003; screenshot review only |
| Main collection pagination | Projects shows pagination with rows, hides it at true/filtered zero | Keep main-page pagination and page size at zero; hide it for zero-result popup lists | E-018, E-023, E-024; later sibling samples are listed below; UX-007 |
| Search icon | Document/Demo history and Project image chooser icons sit above inputs; Media Library places it inside | Use contained shared input anatomy | B-EV-088, B-EV-089, B-EV-076; UX-010 |
| History event row | Both histories repeat some heading/summary pairs | Suppress only equivalent summaries; retain informative details | B-EV-088, B-EV-089; UX-011 |
| Reader progress | Document progress remains green across all six publication presets | Use semantic themed fill with value text and adequate contrast | E-059–E-064; UX-013, no measured contrast claim |
| Clear controls in filtered empty | Members shows two Clear filters actions; Projects shows toolbar Clear and centered Clear filters | One clear-all action when effects are equivalent; first verify Projects search-only semantics | E-083, E-023; UX-016; visual judgment |

- **Callout labels:** Tip and Alert private preview both repeat their outer heading inside the callout (UX-019, E-094). Retain one consistent labeled callout; verify the published reader and outline/accessibility semantics before changing shared rendering.

- **Form field width:** Document metadata places Language and Tags in cramped side-by-side columns; Profile uses full-width stacked fields (UX-020). Use readable stacked fields in the inspector while preserving validation and semantics.

- **Read-only sharing:** Document publication review replaces publishing with read-only guidance; Share retains a disabled creation form below its role explanation (UX-022, E-125). Keep available actions and permission explanation, and omit unusable creation inputs for this state; preserve management controls for authorized users.

- **Slug validation:** malformed syntax marks the slug inline, while duplicate server response appears at dialog top and leaves the field valid (UX-023). Associate both field-specific errors with the field while preserving a top-level alert if helpful.

- **Long content:** the saved Document view expands past the viewport for long unbroken title and summary (UX-025), while A’s long-text Project Overview/list and B’s Document editor/list samples wrap within 1440 CSS pixels. Use shrinkable, wrapping content and keep saved-view actions reachable; other detail surfaces require verification.

- **Link analytics Back:** Project Shared Links origin returns to that list; Document Share origin says “Back to Links” but returns to saved Document (UX-026). Restore or accurately label each destination while preserving origin context.

- **Main collection pagination:** Projects and Organization Invitations hide pagination in tested zero-result states (UX-007); the populated Document and Demo collections retained it on A's no-match searches. Preserve a consistent main-collection convention while keeping popup-list behavior separate.

- **Invitation identity:** two same-minute copied invitations have identical visible rows, while confirmations expose distinct seconds (UX-028). Provide a stable non-secret reference throughout creation, list and confirmation; never reveal bearer URLs.

- **Coordinate presentation:** Guide X displays `45` while Y entered as `55` returns a clipped long decimal (UX-029). Use a consistent concise representation without sacrificing valid precision or modifying stored geometry.

- **Sequential and roving focus:** Document Contents reverse Tab and Demo outline, image chooser and Project search results forward Tab visit a nested Button and parent row for the same label (UX-030; A-TSK-E001–E013 for Project search). Coordinate sequential and roving focus while retaining arrow keys, activation, focus visibility and dialog return; inspect sibling lists before applying a shared convention.

- **Invitation recovery:** recovered creation repeats the unavailable-link/revoke guidance, while a resolved revoked dialog retains a pending question heading (UX-031, E-424/E-426). Present the instruction once and use a neutral status heading; preserve the reference and authorization behavior.

- **Publication response uncertainty:** the sampled Document dialog presents Check publication status as its only visible action, while the Demo dialog also shows Back to editor and an explanation that the result can be checked later (DESK-E220/DESK-E222). This is a visual comparison, not proof of a focus trap or equivalent persistence rules; inspect dismissal and recovery behavior before deciding whether to standardize it.

- **Receipt-dependent readiness:** Document cover can remain disabled with generic prerequisite copy while saved status is shown and receipt checks are held (UX-032, E-479–E-483). Show the actual pending state when reliably known; preserve guarded writes and distinct failure feedback.

- **UX-032:** In repeated controlled receipt holds, both saved Document and Demo editors show generic disabled-cover guidance alongside “All changes saved”; after release, Choose cover becomes enabled. This is a copy-clarity observation, not proof of failed save or authorization. E-479–E-483; DESK-E226–DESK-E230.
- **UX-010:** The Project image chooser magnifier is visibly above its field in all six sampled internal themes at both tablet widths (B-THE-001–B-THE-012); selections, contrast and touch were not evaluated in that sweep.
- **UX-033:** In sampled HTML export ready states, the heading appears above the fixed footer while Download starts below the displayed dialog region; programmatic focus scrolls the action into view (E-491; original E-485/E-489/E-490 captures restricted because a filename matched a synthetic Link path component). Other formats and widths remain to be checked.
- **UX-034:** Initial Invitations, Project media picker, Demo History and Media Library read failures share generic uncertain-result wording. Name the affected collection for initial reads and keep uncertain-write recovery separate. Media Library already has a clear failure heading and Retry, so remove the redundant generic sentence there (DESK-E231–DESK-E233, B-PKE-001–B-PKE-004, B-DHR-E001–E004, B-MLH-E006–E007).
- **UX-035:** Reviewed private Document preview retains status and Back but has no reader-shaped placeholder during a controlled appearance hold; use a restrained neutral structure and retain truthful status (E-497–E-501). Other readers remain unverified.
- **UX-036:** A failed Media Library thumbnail retains metadata and shows “Preview unavailable,” but offers no visible retry guidance; a reload restored the image in one simulated abort. Other image surfaces and automatic recovery remain unverified (DESK-E237–DESK-E239).
- **UX-035 sibling:** A cold saved Demo inspection view displayed only “Loading saved Draft…” in a large bordered panel during a controlled hold (B-DCE-001–B-DCE-003). Any placeholder should match this separate saved-view layout; collaborative editor loading remains unverified.
- **UX-037:** Empty saved Demo and Document views share Section/Chapter and Document Text block advice; use content-specific Chapter/Screen and Section/Step or Text language (B-ECE-001–B-ECE-003).
- **UX-038:** Saved/editor Demo transitions change the visible mode without updating the `contentEdit` route indicator in the sampled flows; refresh reopens the mode encoded by the old address (E-518–E-522). Check Document, history and capture returns before settling a common route convention.
- **UX-039:** Direct private Document Preview → Back focused Review & publish in repeated keyboard samples at desktop and tablet; return to the invoking Preview control when available. A separate Demo preview returned to its selected Chapter heading and used a different entry method, so it is not automatically classified as defective (DESK-E254–E260, B-DKE-002–010, E-527/E-528).

- **Export error copy (reviewer judgment):** a simulated pre-dispatch tablet HTML export failure displayed “Failed to fetch” beneath the contextual heading and offered Refresh source review; recovery reached a ready state (B-EFE-001–004). Consider plain-language guidance for this error while preserving distinct uncertain-result and authorization guidance. The injected text is not proof of every browser’s real failure wording.

- **Initial collaboration wording (reviewer judgment):** a synthetic socket held before any connection produced “Connection lost” alongside an accurate waiting status and guarded controls (E-547–E549). Consider distinguishing initial connection from a lost established connection; this instrumented sample does not establish natural timing or a real outage.

- **Placeholder contrast:** Project-search placeholder resolved below 4.5:1 in five sampled Internal presets, with Midnight Signal above; its explicit label remained visible (UX-041, E-572–E-583). B independently measured the Ossie Pop Project pair and the Media search placeholder at both tablet widths (B-MPC-E001–E005). Inspect shared Input consumers and surface colors before changing a shared token.
- **History keyboard return:** a tablet error/retry/detail path ended with BODY focus on return to saved Demo, whereas a distinct no-failure repeat returned focus to the Demo heading (B-HKR-E001–E015). The paths differ and no uniform focus defect is inferred; repeat comparable paths and assistive-technology announcements.

- **UX-042:** A zero-Screen Demo review shows both the first-Screen prerequisite and a dependent Finish-path issue, with both sampled Review actions leading to the same empty Chapter (A-EDR-E001–E014). Prefer the actionable first prerequisite until a starting Screen exists, while retaining all blocking validation for an actual Screen and independent destinations.

- **UX-002 Media sibling:** At both tablet widths the selected “Recently added” Sort value truncates in four Internal presets; Citrus Field truncates at portrait only and Atelier fits in both sampled states (B-TMM-E001–E030). Preserve full selected values across collection toolbars rather than relying on opening the menu.

- **UX-014/UX-016 Members sibling:** Search-only no-match at portrait shows a role-filter suggestion while Any role is selected and two “Clear filters” buttons in all six Internal presets (B-OTM-E001–E030). Describe active criteria accurately and retain one tested reset; landscape full simultaneous visibility and the reset actions were not established in this sweep.

- **UX-027 Finish sibling:** A CTA-only self-Chapter loop showed Guide-only Finish-repair guidance, while changing the CTA to Finish produced a ready fresh review (A-DFR-E001–E014). Name applicable Guide or CTA actions without weakening stale-review or publication validation.

- **UX-033 zoom sibling:** At a 1024×768 emulated output and verified 200% browser zoom, the Demo review heading and persistent footer are visible while the issue starts below the scroll region; Tab brings its action into view (A-ZA-E007/A-ZA-E009). Reflow short dialogs to keep actionable context visible while preserving all actions and focus behavior.

- **UX-033 validation sibling:** At a 1024×768 emulated output and native 200% browser zoom, Create Project validation focused the name field while its visible label was above the dialog viewport in two sessions; its inline error still named the field (A-ZPV-E001–E027). Preserve visible label/error context when scrolling focused invalid fields, without changing focus or accessible associations.

- **UX-043:** Matched reviewed Document preview trials sampled different next-Tab starting points after direct success versus failure/Retry (A-PFC-E001–E047). Choose a consistent reader-ready focus target without stealing user-moved focus, while preserving Escape return and access guards; actual screen-reader speech remains unverified.

- **UX-002 Shared Links sibling:** All six sampled Internal themes truncated “Documents & Demos” at landscape tablet width in populated and no-match states; Quiet Current also truncated status and sort values. The sampled portrait controls showed them in full (B-TSL-E003–E031; populated captures E001/E002/E005/E006/E009/E010/E013/E014/E017/E018/E021/E022 restricted after slug detection). Preserve full selected values without relying on the results summary or open menus.

- **UX-044:** The Analytics date inputs show clipped or low-prominence picker glyphs in the scoped theme captures (B-TAE-E001–E030). Address spacing and theme-aware styling in the shared control while preserving date and picker behavior; contrast and interaction remain unmeasured.

- **UX-045:** An initial pending collaboration connection uses the same loss/unconfirmed-change warning as a later interrupted session (B-THC-E001–E013). Distinguish first connection, initial failure and established-connection loss while retaining guarded operations and truthful local-change feedback.

- **UX-046:** After a stale ownership conflict, the refreshed candidate panel retains the new current Owner as its old proposal (A-SOR-E001–E015). Clear or revalidate stale selection against the refreshed eligible list, while preserving server checks; subsequent activation of that obsolete proposal was not tested.

- **UX-047:** The ownership conflict renders a generic warning immediately before a detailed warning and action (A-SOR-E005/A-SOR-E010–E015). Keep the detailed explanation and a meaningful announcement while removing the duplicate generic text.

- **UX-048:** In sampled stale Member-add and Settings-save denials, the read-only results had no visible explanation of the rejected action at approximately one second (A-SMA-E001–E011/A-SSA-E001–E011). Keep a contextual, perceivable result while preserving the authorization denial; transient and screen-reader feedback are unverified.
