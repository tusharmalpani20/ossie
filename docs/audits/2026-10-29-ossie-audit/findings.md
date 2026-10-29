# Findings

Historical observations; severity reflects user impact, not implementation effort. IDs are stable. These observations do not certify untested application behavior.

## Entry

### UX-001 — Repeated signup explanation competes with the form

- Category: copy / usability judgment. Severity: Low; the primary task remains clear. Effort: small, subject to copy review.
- Task and impact: a new user scans the account form; the text beneath the primary button repeats the Organization choice already explained under the heading.
- Route/state: signup `/`; actor anonymous; viewport 1440×1000 CSS, default theme; fixture none.
- Steps: open the signup page and compare the introductory sentence with the copy below Create account.
- Expected: essential guidance is concise and located where it supports the choice. Actual: the introduction says “Start with your own Organization, or accept an invitation after signing up.” Below the button it says “Creating an account lets you join an Organization or create one. Publishing and sharing stay under your control.”
- Evidence: E-001 (local-only), inspected full page; independent Reviewer A also noted the repetition. This is a screenshot-only editorial judgment, not a functional failure. Confidence: medium; no user research was performed.
- Proposal: REMOVE the sentence beneath the button. The invitation path remains explained above the form; review the publishing-control statement separately if it is required product guidance.
- Related: none yet. Future verification: open signup on desktop and both tablet sizes and ensure the invitation path and primary action remain clear without the repeated sentence.

## Organization overview

### UX-002 — Selected Project filter and sort values are truncated at desktop widths

- Category: visual / usability. Severity: Low; opening the menu reveals the full selection. Effort: small, contingent on shared layout review.
- Task and impact: an Admin scans the current ordering of Projects. The closed Sort control hides the end of its selected label, so the ordering cannot be read without opening it. On the Projects library at 1280, Status also truncates “Active Projects” and Role truncates “Shared with me”.
- Route/state: Organization overview, empty Projects; actors A and C, each an Admin of a different synthetic Organization; 1440×1000 CSS, default theme.
- Steps: create/open an empty Organization overview; inspect Sort; open the menu. Reviewer B spotted it in A's screenshot and the coordinator reproduced it independently in Gamma.
- Expected: the selected value “Recently updated” is readable at desktop width. Actual: the closed control shows “Recently u…”; the menu displays “Recently updated” in full.
- Evidence: E-006 (local-only) and E-007 (local-only), both visually inspected. E-067 (local-only) shows the same truncation on populated Gamma at 1280×800. Direct visual observation, high confidence for tested desktop states; tablet remains unverified. E-072 (local-only) also shows Status and Sort truncation in the Projects library at 1280×800; E-076 (local-only) shows the Role label truncated at that width.
- Proposal: give the Sort control enough width for its selected value, allowing the toolbar to wrap when needed. Preserve accessible names, input space, and menu behavior. Check equivalent collection toolbars before choosing a shared convention.
- Related: potential search placeholder clipping in the same toolbar is an unverified separate observation. Future verification: inspect selected options at desktop and both tablet widths, in empty and populated views, and check keyboard and theme variations.

### UX-003 — Profile action order differs from the Create Project dialog

- Category: consistency / visual. Severity: Low; both actions are labelled. Effort: small, subject to shared form review.
- Task and impact: a user edits profile details or creates a Project. Changing the relative position of Cancel and the primary action makes repeated form interactions less predictable.
- Route/state: My profile, pristine; Create Project dialog; actor A, Alpha Admin; 1440×1000 CSS, default theme. Synthetic profile and Project.
- Steps: open My profile and inspect Account details actions; open Create Project and compare the action row. Reviewer B identified the difference; coordinator inspected both contextual screenshots.
- Expected: where actions sit side by side, Cancel precedes the primary action. Actual: profile places “Save changes” before “Cancel”; Create Project places “Cancel” before “Create Project”.
- Evidence: E-008 (local-only) and E-009 (local-only). Observed visual inconsistency; high confidence in these states, no claim that either action fails.
- Proposal: place Cancel before Save changes in the profile action row; adopt the same convention for comparable side-by-side forms. Preserve logical keyboard order and responsive layout. Do not introduce a colored footer band.
- Related: inspect other forms before selecting a shared implementation. Future verification: edit then cancel and save on desktop and both tablet layouts; verify action order, focus and persistence.

## Document authoring and publication

### UX-004 — First-Step position repeats both ends

- Category: copy. Severity: Low; placement remains unambiguous in an empty Section. Effort: small.
- Task/impact: an author adds the first Step and reads the proposed position; redundant boundary wording is awkward.
- Route/state: Document editor, Add a Step in an empty Section; B, Project Owner; 1440×1000 default; synthetic Document `01M61YAW2T8BZ71Z9VGXE4Z7HZ`.
- Steps: create a Document, choose Add first Step in its empty Workflow Section and inspect the proposal. Reviewer A spotted this in B's initial screenshots; B reproduced on a second Document.
- Expected: describe the single position once. Actual: “Proposed Step ‘New Step’ in ‘Workflow’, at the start, at the end.”
- Evidence: E-019 (local-only), directly observed in reproduced state and inspected by coordinator; confidence high. No functional insertion failure claimed.
- Proposal: “Proposed Step ‘New Step’ in ‘Workflow’, as the first Step.” Substitute actual Step/Section names. Related: UX-005–006 share the Document authoring copy review. Future verification: first, middle and last positions with multiple Steps at desktop and tablet widths.

### UX-005 — Attachment success retains instructions for an empty Step

- Category: copy / usability. Severity: Low; success text and preview still indicate completion. Effort: small.
- Task/impact: after attaching an image, an author sees an instruction to choose an image for a screenshot-less Step, conflicting with the confirmation.
- Route/state: screenshot attachment confirmation; B, Project Owner; 1440×1000 default; synthetic Document `01M61YAW2T8BZ71Z9VGXE4Z7HZ` and uploaded image.
- Steps: add a Step without an image, choose a Library image, review and attach it; inspect the confirmation. A identified the conflict and B reproduced on a second Document.
- Expected: confirmation describes the completed attachment. Actual: “Reproduction step · Choose or upload a Project image, then review it for this screenshot-less Step.” appears above “The Step now uses the selected screenshot.”
- Evidence: E-020 (local-only), visually inspected; high confidence for this state. No attachment failure claimed.
- Proposal: replace the obsolete instruction with “Screenshot attached to Reproduction step.”, using the actual Step title. Related: UX-004 and UX-006. Future verification: attach, replace and cancel on desktop/tablet, ensuring each state gives accurate guidance and return action remains usable.

### UX-006 — Singular publication counts use plural labels

- Category: copy. Severity: Low; numeric counts remain understandable. Effort: small.
- Task/impact: author checks a one-Step publication before and after publishing; incorrect grammar distracts from review.
- Route/state: Document publish review and confirmation; B, Project Owner; 1440×1000 default; synthetic one-Section/one-Step Document `01M61YAW2T8BZ71Z9VGXE4Z7HZ`.
- Steps: publish a Document with one Section, one block, one Step and one image; inspect review and confirmation. A identified the copy and B reproduced it on a second Document.
- Expected: count-aware singular and plural labels. Actual: “1 Steps in Document order. Prose and supporting blocks are included.” and “1 Sections · 1 blocks · 1 Steps · 1 images”. Project recent work also shows “Document · 1 Steps · Has Publication” for B’s one-Step Document (E-070).
- Evidence: E-021 (local-only), E-022 (local-only), inspected by coordinator; high confidence for one-item values. No publication failure claimed.
- Proposal: “1 Step in Document order. Prose and supporting blocks are included.” and “1 Section · 1 block · 1 Step · 1 image”; use plurals for other counts. Related: UX-004–005; include Project recent work. Future verification: zero where allowed, one and multiple items, review/confirmation and both tablet layouts.

## Projects

### UX-007 — Projects pagination disappears when there are no results

- Category: consistency / usability. Severity: Low; clearing filters restores results and the previously selected page size. Effort: assess shared collection implementation.
- Task/impact: a user filters Projects to zero matches or opens an empty Organization. The main collection hides page size and pagination, contrary to the requested main-page convention, so the current pagination setting cannot be inspected or adjusted in this state.
- Route/state: Projects, true-empty Gamma and filtered-zero Alpha; C and A, Organization Admins; 1440×1000 default; Gamma zero Projects, Alpha three Projects.
- Steps: in Alpha Projects set Per page to 50, search `audit-no-match-zzzz` and submit; inspect the card, then clear filters. Separately switch to empty Gamma Projects. A performed the filtered scenario; coordinator inspected both states.
- Expected: main collection pagination and page-size controls remain present at zero as well as one or more results. Actual: both zero states omit them; after clearing the filter the three rows and Per page 50 return.
- Evidence: E-018 (local-only), E-023 (local-only), E-024 (local-only), all inspected. Observed in Projects at that checkpoint; high confidence for tested desktop states. Subsequent sibling observation below.
- Proposal: retain the main collection pagination area and current page size in true and filtered empty states, with unavailable navigation disabled and truthful zero-result status. Popup zero-result lists follow the separate convention to hide pagination. Related: inspect shared collection consumers before combining tasks. Future verification: zero, one, multi-page and filtered-zero results, size changes, reload and both tablet layouts.

A later populated Gamma Project collection again omitted pagination for a confirmed no-match query; Clear filters restored its 101-result list (E-540–E-542/E-545–E-546). B independently inspected the no-match screenshots. A simulated read-failure retry reached the same zero state; the response hold and retry sequencing are driver observations. This extends UX-007 to that larger synthetic collection, without establishing other collections or widths.

## Demo playback

### UX-008 — Public Demo repeats completion guidance and exposes crop-fit detail

- Category: copy / usability judgment. Severity: Low; the Finish action is available and works in the tested one-Screen Demo. Effort: small, subject to multi-Screen review.
- Task/impact: a public viewer follows a Demo. Normal image-fit status and two similar completion explanations add reading without a viewer action for the image-fit detail.
- Route/state: anonymous public Demo, final Screen; B's synthetic one-Screen published Demo `01M61Y8MD447Z5PZ9D6Z0424Y5`; 1440×1000 default. Reviewer A identified the copy; B reopened and restarted the reader and confirmed it; coordinator inspected the capture.
- Steps: open the synthetic published Demo and inspect text beneath the image and navigation. Actual text includes “Screenshot fits the stage without cropping.”, “The last Screen needs an explicit Finish action to complete the Demo.” and “Skip and Chapter navigation browse this saved copy. Only an explicit Finish action completes the journey.”
- Expected: concise task-relevant guidance while retaining meaningful error/status information. Evidence: E-028 (local-only); observed text is confirmed, redundancy is an editorial judgment. Confidence high for this one-Screen state; multi-Screen and error states unverified.
- Proposal: REMOVE the normal “Screenshot fits the stage without cropping.” status; replace the overlapping completion explanations with one concise instruction, “Choose Finish Demo to complete this Demo.” Preserve meaningful image errors and ensure multi-Screen navigation remains understandable. Related: none yet. Future verification: one- and multi-Screen readers, restart, Finish, skip/chapter navigation, error states and desktop/tablet layouts.

## Shell and Project settings

### UX-009 — Saved Project settings disables Organization switching and sign-out

- Category: usability friction. Severity: Medium: two common shell actions are unavailable on a clean settings screen, with a navigation workaround. Effort: assess existing dirty-state guards.
- Task/impact: a multi-Organization Project Owner wants to switch Organizations or sign out after saving settings. The switcher is disabled without an explanation; Sign out is disabled with an instruction to leave Project settings first.
- Route/state: Project Settings, saved/reloaded with no pending edits; C, Alpha Member and Project Owner plus Gamma Admin; 1440×1000 default; C's synthetic Member Project.
- Steps: open Project Settings, save a description, reload, try the disabled Organization switcher, then open the account menu. Navigate to a different Project page to use these actions. The coordinator observed this directly; A independently reproduced it on Boundary and confirmed both actions are enabled on Project Overview.
- Expected: shell actions work when the settings form is clean; if there are unsaved changes, protect them with a clear discard/stay decision. Actual: switcher remains disabled with no visible explanation and account menu says “Return from Project settings to sign out.” with disabled Sign out, despite saved state.
- Evidence: E-027 (local-only), E-030 (local-only), E-031 (local-only), E-032 (local-only), visually inspected. Source inspection indicates these controls are disabled while on the settings route, but the user-facing behavior is the browser observation. High confidence in the observed clean state; later clean/dirty shell sampling is described below.
- Proposal: enable switch and sign-out for a clean form; route dirty actions through the existing unsaved-change guard with explicit stay/discard and focus return. Preserve pending-save and authorization behavior. Related: UX-003, shared form-navigation consistency. Future verification: clean, dirty, saving and failure states, switch/sign-out and browser navigation on desktop/tablet, with both owner and Admin roles.

A later same-Project comparison captured clean and unsaved Description states at 1440×1000, 1024×768 and 768×1024 CSS (C-SDS-E001–E016). The switcher was disabled and the account menu's Sign out had `aria-disabled=true` in both states at every sampled width; the menu retained the instruction to return from Project Settings. Cancel changes restored the input and a protected Project read matched the original fields and revision 2. A independently reviewed the images and record, not a replay. This extends the observed disablement to tablet and dirty forms; it does not test a dirty switch/sign-out guard because those actions remained disabled, or establish pending-save or failure behavior.

B independently reproduced the clean Settings behavior on a newly created synthetic B Project at 1440×1000, 1024×768 and 768×1024 CSS pixels (B-CSS-E001–E011). Recorded DOM states show the Organization switcher disabled and Sign out `aria-disabled=true` in clean Settings, while both were enabled on that Project’s Overview; A reviewed the evidence without replay. No Organization switch was attempted. The sampled Project response matched before/after at revision 1. Overview signout returned a recorded 200, while the entry-view and wrapper-restoration equality observations were operator-attributed without retained snapshots or wrapper code. This does not establish that every signout path is blocked, or behavior on physical devices or actual screen readers.

## History

### UX-010 — History search icon is detached from its field

- Category: visual consistency. Severity: Low; search works in both tested histories. Effort: likely shared component/layout, confirm both consumers.
- Task/impact: authors search Document or Demo history. The magnifier sits above and partly touches the field instead of aligning inside it, making the control look unfinished.
- Route/state: Document and Demo history with `duplicated` search; B, Project Owner; 1440×1000 default; synthetic Document and Demo. A noticed the issue and B repeated both searches; coordinator inspected screenshots.
- Steps: open each history, search `duplicated` and inspect the search field; compare Media Library search. Expected: icon aligns inside the input as in Media. Actual: icon floats above both history inputs; search still returns one matching event in each.
- Evidence: B-EV-088 (local-only), B-EV-089 (local-only), B-EV-076 (local-only). Direct visual observation; high confidence for these desktop states. No search malfunction claimed.
- Proposal: use the Media Library's contained search-icon anatomy for both history surfaces, maintaining input label, focus ring and keyboard behavior. Related: UX-011. Future verification: Document and Demo history at desktop/tablet, with long query, focus, error/empty states and relevant themes.

### UX-011 — History rows repeat identical event descriptions

- Category: copy / usability judgment. Severity: Low; audit information remains visible. Effort: small, subject to meaningful-summary preservation.
- Task/impact: authors scan history, where repeated text adds noise without information.
- Route/state: Document and Demo history filtered to `duplicated`; B, Project Owner; 1440×1000 default; synthetic content.
- Steps: search each history for `duplicated`. Actual examples: heading “Step duplicated” followed by “Step duplicated.”; “Demo Screen duplicated” followed by “Demo Screen duplicated.” A identified the repetition and B reproduced both. Expected: retain descriptions that add information without duplicating the heading.
- Evidence: B-EV-088 (local-only), B-EV-089 (local-only); observed copy, editorial judgment, high confidence for these rows. No missing audit event asserted.
- Proposal: omit the summary only when it duplicates the heading apart from punctuation; retain meaningful details such as the before/after position in move events. Related: UX-010. Future verification: duplicate and move events in both histories, including actor/time, search and accessible reading order.

## Public Document reader

### UX-012 — Optional screenshot absence is presented to readers as a status

- Category: copy / usability judgment. Severity: Low; text-only content remains readable. Effort: small, but distinguish absent media from failed media.
- Task/impact: an anonymous reader sees an authoring detail despite having no action to take when a Step intentionally has no image.
- Route/state: Gamma public Document with one intentionally screenshot-less Step; anonymous; 1440×1000 in six publication themes. Coordinator created and published the synthetic Document; A independently reviewed screenshots.
- Steps: open the local Link to the text-only Step. Actual: “This Step has no screenshot.” appears beneath the body. Expected: present the authored text without an unnecessary empty-media notice when the image is optional.
- Evidence: E-059 (local-only) through E-064 (local-only); direct text observation; recommendation is editorial judgment. High confidence for this optional absence; failed image states are not tested.
- Proposal: REMOVE the notice for intentionally absent optional media; retain a distinct useful error/retry treatment when an expected image fails. Related: UX-008 removes normal implementation details from Demo playback. Future verification: optional absence, genuine image failure, Document reader/embed and desktop/tablet themes.

### UX-013 — Public Document progress fill ignores theme palette

- Category: visual consistency. Severity: Low; numeric “Step 1 of 1” remains visible. Effort: assess shared progress styling and contrast.
- Task/impact: a reader sees a vivid green progress bar across visually distinct publication themes, including purple, pink, plum and blue themes.
- Route/state: same Gamma one-Step public Document; anonymous; 1440×1000 across six publication presets. Coordinator changed the saved publication theme and reloaded the existing Link; A independently compared screenshots.
- Steps: in the synthetic Organization, save each publication preset in turn, reload the same public one-Step Document Link, and compare the progress fill and value text. Restore the original appearance afterward.
- Expected: progress treatment follows the current semantic theme and communicates its value without color alone. Actual: the fill appears the same green in all captures; text gives the current step.
- Evidence: E-059 (local-only), E-060 (local-only), E-061 (local-only), E-063 (local-only), E-064 (local-only). Observed visual inconsistency, not a measured contrast or accessibility failure. High confidence for shown themes/state; multi-Step behavior remains untested.
- Proposal: use a theme-aware semantic progress fill with sufficient contrast, preserving value text and accessible progress semantics. Related: six-theme consistency review. Future verification: all six themes, one and multi-Step Document readers and embeds on desktop/tablet; measure contrast where applicable.

## Media Library

### UX-014 — Filter-only empty state describes a search that was not entered

- Category: copy / usability. Severity: Low; changing or clearing filters remains available. Effort: small.
- Task/impact: an author filters Media by Screenshots without entering a search term. The summary and empty state refer to a search, making it less clear why results are empty.
- Route/state: Media Library, Screenshots filter, blank query; B, Project Owner; 1440×1000 default; Project with 104 manual-upload assets and no captured Screenshots. B reproduced at 101 and 104 assets; coordinator inspected the latter capture.
- Steps: open Media Library, leave Search media blank and choose Screenshots. Expected: state names the active filter and describes no matches. Actual: “Search Screenshots” and “No media matches this search.” appear even though no search was entered; support text says “Change the search or filters to find your saved media.”
- Evidence: B-EV-096 (local-only); directly observed copy and filter state, high confidence. No filter malfunction claimed.
- Proposal: show “Filter: Screenshots” for the filter-only summary and “No matching media” for the empty heading; retain the existing search-or-filter recovery text. Related: UX-007 covers another collection's zero-result presentation. Future verification: filter-only, query-only, both and true-empty states with cleared filters, on desktop/tablet and themes.

### Subsequent Members search-only guidance — UX-014

In B’s Organization Members search-only no-match state with Role set to “Any role”, all six portrait-theme captures say “Try another name or email, or clear the role filter.” (B-OTM-E001–E030). B and A independently inspected the captures; the inactive role-filter suggestion is unhelpful in this state, an editorial judgment rather than an action failure. Use “Try another name or email, or clear your filters.” for this state, retaining the existing clear action. Check role-only and combined states before applying a shared message; actual reset actions, speech and touch were not tested in this sweep.

## Portal extension connection

### UX-015 — Invalid connection request retains instructions for a nonexistent code

- Category: copy / usability. Severity: Low; the error and Back action provide a recovery path. Effort: small, but preserve security guidance when a code actually exists.
- Task/impact: a signed-in user opens the portal connection route without a valid request. The page directs them to approve and copy a code and warns about “this code”, although the error state provides neither an approval action nor a code.
- Route/state: `/extension/connect` without request parameters; C signed in; 1280×800 default; no installed extension involved.
- Steps: open the route directly, inspect the invalid-request message and below-fold guidance, then select Back to Ossie. Actual: “Approve access to this instance, then copy the one-time code into the extension.” and “Do not share this code. It works only for the extension request you approved and expires after five minutes.” remain alongside “This extension request is incomplete or invalid. Return to the extension and open a new sign-in request.” Back returns the workspace.
- Expected: show the invalid-request recovery guidance without referring to an absent code. Evidence: E-074 (local-only), E-075 (local-only); coordinator interacted and A independently reviewed the screenshot. High confidence for this invalid route; valid approval/code states and native extension are untested/excluded.
- Proposal: REMOVE the approval/copy instruction and code-specific footer only for incomplete/invalid requests; retain the invalid-request recovery text and show security guidance when an actual code is issued. Related: state-specific messaging. Future verification: invalid, expired, valid approval and issued-code portal states, keyboard and desktop/tablet; native extension remains a separate manual pass.

## Organization Members

### UX-016 — Filtered-empty Members repeats the same clear action

- Category: visual consistency / usability judgment. Severity: Low; either visible action provides an apparent recovery path. Effort: small.
- Task/impact: an Admin filters Members to no results and sees two identically labelled “Clear filters” buttons in the same collection card, creating redundant choices.
- Route/state: Alpha Organization Members, `audit-no-match-zzzz` query and Members role filter; A, Admin; 1440×1000 default; three synthetic members. A drove the scenario; B independently reviewed the screenshot and coordinator inspected it.
- Steps: enter a no-match query, select Members role and submit. Compare the toolbar action with the centered empty-state action. Expected: one clear, discoverable reset control. Actual: both are labelled “Clear filters” and visible simultaneously.
- Evidence: E-083 (local-only). Screenshot-based redundancy judgment; coordinator separately tested both actions on Gamma search-only and each cleared the query and restored the member (E-091, E-092). The centered action also cleared combined search and role; toolbar combined and role-only equivalence remain untested. High confidence that two actions are visible; removing one is an editorial judgment, not a demonstrated functional failure. Projects has a separate toolbar “Clear” plus centered “Clear filters”, whose semantics must be checked before applying a shared convention.
- Proposal: retain the toolbar “Clear filters” and remove the duplicate centered action when the toolbar is present, keeping the no-match guidance and keyboard-reachable recovery. Related: UX-007 addresses zero-result pagination in Projects. Future verification: test search-only, filter-only, combined and narrow layouts, keyboard focus and clear behavior.

### Subsequent tablet Members theme observation — UX-016

B’s search-only no-match state with Any role showed both “Clear filters” buttons in all six portrait Internal-theme captures (B-OTM-E001–E030). A independently reviewed the images, not the actions or theme-save sequence. At landscape the centered button is below the captured viewport, so simultaneous visibility is not established there. This extends the redundant-action judgment; no reset action was exercised in this sweep.

### Subsequent sibling observation — UX-007

A later checked Alpha Organization Invitations: with six synthetic invitations and Per page 50, a no-match search hid pagination in this main collection; clearing restored six rows and the 50 selection. E-131 (local-only) shows the zero state. This extends the same convention issue to Invitations, not all collections; tablet and true-empty Invitations remain untested.

## Document editing feedback

### UX-017 — Undo restores a Step while the status still says it is deleted

- Category: functional feedback / usability. Severity: Medium: the restored content is present but the persistent contradictory status leaves an author unsure whether recovery succeeded. No data loss was observed. Effort: inspect shared operation feedback and related Undo states.
- Task/impact: author deletes a Step and immediately undoes the deletion. The Step returns, while the page still tells the author it was deleted and Undo can restore it.
- Route/state: Document editor after Step deletion then Undo; B, Project Owner and D, Project Member on separate synthetic Documents; 1440×1000 default. B reproduced twice; A independently reproduced on D's Document and observed the message for 5.5 seconds.
- Steps: add a Step, delete it through confirmation, click Undo, observe the outline and status. Expected: restored Step and feedback agree. Actual: Step reappears while “Step deleted. Your Undo can restore it.” remains; Redo becomes available. A's before/after captures show the restored Step and the unchanged status.
- Evidence: E-084 (local-only), E-085 (local-only), B-EV-121 (local-only). Directly observed and independently reproduced; high confidence for this Step flow. A sampled Demo card deletion/Undo did not show the same stale notice; other deletion types and failed/unknown Undo are untested.
- Proposal: on confirmed successful Undo replace the deletion status with “Step restored.” or clear it; keep truthful pending/error/unknown states and do not claim restoration before confirmation. Related: loading/operation feedback audit. Future verification: delete/Undo/Redo, failed and uncertain Undo, peer changes, keyboard and both tablet layouts; inspect sibling block and Demo operations.

## Media upload feedback

### UX-018 — Rounded file size makes the over-limit error appear self-contradictory

- Category: copy / validation clarity. Severity: Low; the oversized file is rejected and the limit is stated. Effort: small.
- Task/impact: author uploads an image one byte larger than the 25 MiB limit. Both file size and limit round to 25.0 MiB, so the error appears to say equal values exceed one another.
- Route/state: Media upload queue; B, Project Owner; 1440×1000 default; synthetic 26,214,401-byte PNG fixture. B performed the upload; coordinator inspected screenshot.
- Steps: choose a valid-type image one byte above 25 MiB. Expected: clear limit explanation. Actual: “25.0 MiB exceeds this instance's 25.0 MiB limit. Resize and choose it again.”
- Evidence: E-086 (local-only), with exact byte size in B's fixture record. Observed client rejection and text; high confidence for this boundary. Server-side limit enforcement was not tested.
- Proposal: “This file exceeds the 25.0 MiB limit. Resize and choose it again.” Substitute the actual configured limit. Related: Media upload validation. Future verification: exactly-at and one-byte-over boundary, larger file, varying configured limits, retry and desktop/tablet; verify server enforcement separately.

## Document callouts

### UX-019 — Tip and Alert labels repeat inside their own cards

- Category: copy / visual simplification. Severity: Low; the content is readable, but repeated headings add visual noise. Effort: small.
- Task/impact: a reader scans Tip and Alert callouts in a Document preview and encounters the same label twice immediately adjacent to each callout.
- Route/state: private Draft preview, Document `01M61YAW2T8BZ71Z9VGXE4Z7HZ` “Audit B copy reproduction”; B, Project Owner; 1440×1000, Ossie Pop. B drove; A and coordinator independently reviewed the screenshot.
- Steps: add Tip and Alert blocks, populate their text, save and open the private preview. Expected: each callout has one clear semantic label. Actual: outer card heading “Tip” repeats the inner “Tip”; outer “Alert” repeats inner “Alert”.
- Evidence: E-094 (local-only). Screenshot-based editorial judgment; high confidence for this preview. Public reader, accessibility tree and other themes are not established by this still.
- Proposal: REMOVE the duplicate outer “Tip” and “Alert” card headings when the callout already carries its label; retain the inner visible label, icon, content and accessible semantics. Check reader and outline navigation before implementation. Related: UX-011 repeated history headings. Future verification: preview and published reader for both blocks at desktop and both tablet widths, screen-reader heading/label behavior and outline navigation across themes.

## Document metadata inspector

### UX-020 — Metadata fields are squeezed into unreadable columns

- Category: layout / usability. Severity: Medium: correction is unnecessarily difficult, although the fields can be edited and the user can scroll their values. Effort: small layout change with responsive regression checks.
- Task/impact: an author enters a language and tags, then corrects invalid metadata. The narrow Language field shows only a fragment of the value and its label and validation text break mid-word, making the error hard to read.
- Route/state: Document Draft details inspector, `Audit Gamma offline recovery` `01M620GJWFN8SAJRAK65VCKVT8`; C, Gamma Owner; Ossie Pop at 1280×800 and 1440×1000 CSS. A independently reviewed 1280 screenshot.
- Steps: open Draft details, enter `not valid!` in Language and two tags with surrounding space, then Apply metadata. Expected: readable labels, input values and associated errors. Actual: side-by-side columns squeeze Language to roughly 60 pixels; “Language” and the error wrap mid-word, and only part of the value is visible. Both validation errors appeared and no invalid values were applied. Corrected `hi-IN` and two tags were saved and survived reload.
- Evidence: E-095 (local-only), E-096 (local-only), E-097 (local-only). Observed visual layout and valid persistence; no keyboard or server validation failure asserted. A compared the single-column Profile form (`desktop/profile-before-1440.png`); high confidence at tested widths; tablet and other themes were untested at this desktop checkpoint, with a later tablet comparison below.
- Proposal: stack Language and Tags vertically at usable inspector width, keep help/error text associated with its field, preserve entered values, and allow inspector scrolling. Preserve truthful unapplied status and Apply/Discard behavior. Related: UX-002 cramped controls. Future verification: valid/invalid/dirty states, focus and screen-reader associations at desktop and both tablet sizes, all themes and zoom.

### Subsequent tablet metadata comparison — UX-020

A separately entered invalid Language and duplicate Tags in a synthetic Roles Lab Document at 768×1024 and 1024×768. In both tablet screenshots Draft details appeared as a wide dialog, the Language value and field-specific errors were visible, and the desktop mid-word wrapping did not recur (A-TMR-E001–E005). B independently reviewed the images; exact widths, DOM attributes, Discard and saved revision are operator observations rather than a retained machine trace. The original desktop inspector finding remains valid for its recorded fixture and widths; this comparison does not establish all tablet states, themes, zoom or screen-reader behavior.

## Invitation account context and read-only sharing

### UX-021 — Invitation review omits the signed-in account

- Category: task clarity / account context. Severity: Medium: a person with multiple accounts cannot identify which account is about to use the invitation on this screen; a user can leave the review to check their account or sign out and sign in as the intended account (these workarounds were not separately tested). No unauthorized acceptance or role escalation was observed. Effort: small UI clarification.
- Task/impact: an existing signed-in user reviews and accepts an Organization invitation. The Organization and offered role are visible, but the screen only offers “Sign out” and does not identify the current account.
- Route/state: existing-account invitation review for Alpha; D, already an Alpha Member offered Admin; 1440×1000, Ossie Pop. A drove and verified identity separately; B independently reviewed the screenshot and coordinator inspected it.
- Steps: sign in as D, open a fresh Alpha Admin invitation in the same session, review before accepting. Expected: enough context to confirm which account will use the invitation. Actual: no name or email in the screen/accessibility snapshot. The screen explicitly says the existing role remains unchanged; after acceptance D remained Member and Alpha retained one Admin.
- Evidence: E-124 (local-only), `desktop/invitation-existing-role-outcome.md`. Directly observed account context omission and driver-confirmed unchanged role; high confidence for this existing-member state. Other invite states untested; no permission defect asserted.
- Proposal: show “Signed in as [email]” near the acceptance action, with the existing Sign out action available to change account. Preserve offered-role and existing-member consequences; do not expose another person's identity. Related: multi-Organization clarity. Future verification: existing/new account, already-member and different-account invite flows, sign out/re-entry, keyboard, both tablet widths and relevant themes.

### UX-022 — Read-only Share displays an unavailable creation form

- Category: visual simplification / consistency. Severity: Low: the read-only reason and disabled actions are visible, but a form that cannot be used adds clutter. Effort: small conditional layout change.
- Task/impact: a Project Member opens sharing to inspect an existing Link and sees “Create another Link” and its disabled fields below a read-only explanation.
- Route/state: published Document Share, D direct Project Member, Boundary Document `01M61Z1YCGX5PJWJKVQ8224Y42`; 1440×1000, Ossie Pop. A drove; B and coordinator independently reviewed screenshot.
- Steps: as D open Share on a published Document with an existing Link. Expected: existing Link actions and clear explanation of unavailable management. Actual: read-only explanation is present, creation/management fields and actions disabled, but the full creation form remains in view. A confirmed name, expiry, slug and Create are disabled.
- Evidence: E-125 (local-only), A's `desktop/member-document-outcome.md`. This is an editorial simplification, not a permission failure; high confidence for this state. Empty-Link and other roles untested.
- Proposal: REMOVE the unavailable creation form for read-only users and retain the concise “Read-only. A Project Owner or Organization Admin can create, rename and revoke Links.” explanation and permitted Link actions. Related: consistent read-only publication review. Future verification: Owner/Admin creation, Member existing/empty Links, focus and analytics/copy access at both tablet widths.

## Link creation validation

### UX-023 — Duplicate slug error is detached from the field

- Category: validation / accessibility / usability. Severity: Medium: users must locate the slug field in a long dialog after a failed submission and the field is not programmatically marked invalid; the alert provides a workaround. No duplicate Link or data loss was observed. Effort: small targeted form feedback change.
- Task/impact: an author creates a Link using a slug already assigned in the Project and needs to correct it. The error appears near the top of a long Share dialog while the slug is below the fold.
- Route/state: Project Shared Links → Create → select a published Document; B Project Owner and independently C Gamma Owner; 1440×1000, Ossie Pop. B reproduced twice on its fixture; coordinator repeated with the existing Gamma Link.
- Steps: choose an existing Publication, enter a name and an already-used slug, and select Create Link. Expected: duplicate error visibly and programmatically associated with the slug field, with a clear correction path. Actual: the top-level alert says “This public Link slug or URL has already been used.”; focus returns to “Share document”; slug `aria-invalid` is `false` and its description references syntax help only. The field is below the initial view. Malformed slug syntax instead receives inline red feedback. Closing/reloading retained the original Link and no new one was created.
- Evidence: E-129 (local-only), E-112 (local-only), B-EV-189 (local-only), B-EV-190 (local-only); sanitized coordinator DOM observation in `duplicate-slug-outcome.md`. High confidence for duplicate Link creation. The top-level error is `role=alert`; no claim that screen readers fail to announce it.
- Proposal: retain the alert if useful, display the same duplicate message next to the slug, set its invalid state and associate its description with the error, and move focus to the field after the server response. Preserve entered values and existing Link. Related: UX-020 form readability. Future verification: duplicate active/revoked/expired slugs where fixtures permit, malformed syntax, success, keyboard/focus, screen reader, both tablet layouts, and network/unknown outcomes.

## Demo keyboard navigation

### UX-024 — Overlapping CTAs make focus appear to select the wrong action

- Category: accessibility / functional usability. Severity: Medium: a keyboard user can activate a different destination from the visible focused label, with alternative controls or author repositioning as workarounds. No external navigation occurred in the reproduction. Effort: address placement and focus presentation together.
- Task/impact: a keyboard reader navigates a Demo Screen whose author added two CTAs at the offered default rectangle. Focus falls on the lower CTA, but the visible label belongs to the upper CTA; Enter invokes the hidden one.
- Route/state: private saved Draft preview, B Demo `01M61Y8MD447Z5PZ9D6Z0424Y5`, Screen 1; B Owner and independently C Project Member; 1440×1000, Ossie Pop. Two CTAs occupy the same default rectangle.
- Steps: add two CTAs without moving their defaults, save and preview. Tab through the Screen until the visible “Jump to review” shows a focus outline; inspect focused element and press Enter. Expected: visible focus clearly identifies the action activated. Actual: focused accessible name “Continue to next screen” is underneath; Enter opens “Copied finish card”. B and C measured identical bounds for the two controls.
- Evidence: E-133 (local-only), E-134 (local-only), E-135 (local-only), B-EV-200 (local-only), B-EV-203 (local-only). Independently reproduced; high confidence for this exact overlap. Public playback, partial overlap and touch remain untested.
- Proposal: prevent silent default overlap when adding CTAs or clearly flag and help resolve it in authoring, and ensure any focused CTA is visually distinguishable and corresponds to the action activated even if authored rectangles overlap. Preserve intentional positioning, accessible names and available actions. Related: CTA placement and keyboard navigation. Future verification: two identical and partially overlapping CTAs with different destinations, keyboard Tab/Shift+Tab/Enter, pointer, public/private readers and both tablet layouts.

## Saved Document layout

### UX-025 — Long unbroken Document text pushes saved-view actions offscreen

- Category: responsive layout / usability. Severity: Medium: common actions are initially outside the viewport and require horizontal scrolling, although they remain reachable. Effort: constrain and wrap content in the saved view, then check sibling layouts.
- Task/impact: a user opens a saved Document with a long title and summary and looks for Edit, History, Analytics or Duplicate; those controls are beyond the right edge.
- Route/state: saved Draft view of B's synthetic Document `01M621ZWK6MGARV3C24WK43878`, 120-character title and 241-character summary containing Unicode plus long unbroken ASCII; B Owner and independently C Project Member; 1440×1000 CSS, Ossie Pop. A independently reviewed the screenshots.
- Steps: create the synthetic title and summary, save/reload, open the saved Document view. Expected: text and actions fit or wrap inside the available page width. Actual: document width 2010px at a 1440px viewport; all four actions begin at x≈1774. Horizontal scrolling to x=570 reveals them. Editor and collection screenshots fit at the same width. The title and summary were not isolated, so the exact trigger is long content rather than Unicode specifically.
- Evidence: E-136 (local-only), E-137 (local-only), E-138 (local-only), B-EV-206 (local-only), B-EV-208 (local-only). Independently observed and measured; high confidence in this saved view. Tablet, other themes and individual text contributions are untested.
- Proposal: permit long unbroken text to wrap within a shrinkable content column and keep the action group within the viewport, preserving readable full title/summary and keyboard access. Check equivalent Demo and saved content layouts. Related: UX-020 narrow metadata fields. Future verification: maximum-length unbroken and Unicode title/summary independently and combined, normal short text, both tablet widths, 200% zoom, keyboard and relevant themes.

### Subsequent isolation — UX-025

B duplicated the synthetic Document for a controlled comparison. The long title with a short summary fit 1440px; a short title with the original long unbroken summary alone produced a 2010px document and offscreen actions. B-EV-215 (local-only) and B-EV-216 (local-only). The long summary is sufficient in this sample; this does not establish a universal title or script boundary. The original two-actor observation remains unchanged.

## Link analytics navigation

### UX-026 — “Back to Links” returns to a Document instead of Links

- Category: navigation / copy. Severity: Low: the destination remains reachable through Share or Shared Links, but the label predicts the wrong place. Effort: small navigation/context correction.
- Task/impact: an author inspects analytics for a Link from the Document Share dialog, then selects “Back to Links” expecting the Link list.
- Route/state: Document editor → Share → existing Link → View analytics; B Owner and independently C Gamma Owner; 1440×1000, Ossie Pop; synthetic B and Gamma Documents.
- Steps: open a published Document's Share dialog, select View analytics on an existing Link, then click “← Back to Links”. Expected: return to a Links surface. Actual: Share closes and the saved Document view appears with “Back to Documents”. B reproduced twice; C repeated on a separate Gamma Document. From the Project Shared Links collection, B observed “Back to Shared Links” return correctly.
- Evidence: E-145 (local-only), E-146 (local-only), B-EV-233 (local-only), B-EV-234 (local-only). Directly observed, high confidence for Document Share origin. Demo Share and other deep-link entries untested.
- Proposal: restore the originating Share dialog's Link list when “Back to Links” is selected; if restoring context is unavailable, use an accurate destination label and preserve a clear route back to Links. Keep the correct Project Shared Links return behavior. Related: navigation consistency. Future verification: both Share and collection origins, keyboard/focus, deleted/unavailable context, Demo sibling and both tablet layouts.

## Demo publication validation

### UX-027 — Missing CTA destination is described as a Guide

- Category: copy / task clarity. Severity: Low: the issue locator identifies the CTA and repair opens it correctly, but mismatched terminology makes the next action less predictable. Effort: small type-specific copy correction.
- Task/impact: an author reviews a Demo whose CTA points to a removed Screen. The issue identifies the CTA but calls it a Guide in the explanatory text and repair button.
- Route/state: B Demo `01M61Y8MD447Z5PZ9D6Z0424Y5`, publication review after deleting a synthetic destination Screen; B Owner, 1440×1000, Ossie Pop. B drove; A and coordinator independently reviewed screenshots.
- Steps: set CTA “Jump to review” to a specific Screen, delete that Screen, then Review & publish. Expected: issue and action consistently identify the CTA. Actual: locator names `CTA 5 “Jump to review”`, while the message is “This Guide’s destination Screen no longer exists.” and action is “Fix Guide destination”. B reports the action opened the correct CTA editor; Undo restored the Screen and readiness, and the original destination was restored without publishing.
- Evidence: B-EV-243 (local-only), B-EV-244 (local-only), B-EV-245 (local-only), B-EV-246 (local-only). Copy directly observed and independently reviewed; functional repair attributed to B. High confidence in the shown terminology mismatch; one CTA-to-Screen deletion only, other destination types and Guides untested.
- Proposal: replace with “This CTA’s destination Screen no longer exists.” and “Fix CTA destination”; retain Guide wording for actual Guide issues, locator, publish guard and repair behavior. Related: exact error terminology. Future verification: broken CTA and Guide Screen/Chapter targets, repair navigation, readiness, keyboard and both tablet widths.

### Subsequent CTA-only Finish repair wording — UX-027

A created a separate synthetic Demo with one CTA to its own Chapter and no Guides. After Review Finish navigation, the visible repair panel said “No Finish can be reached from the Demo start. Repair the Guide destinations.” and “The Draft is retained. Add or move Screens, or change a Guide destination, to repair its navigation.” A changed that CTA to Finish; a supported read reported the saved destination, the old review remained guarded as stale, and a fresh review offered Publish without activating it (A-DFR-E001–E014). C independently reviewed the images and saved-read record, not a replay. The Guide-only wording is a bounded task-clarity judgment for this CTA-only graph, not a broken navigation guard or proof about all graph types. Use “No Finish can be reached from the Demo start. Add or change a Guide or CTA to reach Finish.” and “The Draft is retained. Add or move Screens, or change a Guide or CTA destination, to repair its navigation.” Verify actual Guide-only, CTA-only and mixed graphs before applying the shared message.

## Invitation management

### UX-028 — Same-minute invitation rows cannot be distinguished visually

- Category: administrative usability / action targeting. Severity: Medium: an Admin may struggle to identify which copied invitation to revoke; reviewing each confirmation is a partial workaround for links created in different seconds. No incorrect revocation or permission failure was observed. Effort: provide a stable non-secret reference in creation and management contexts.
- Task/impact: an Admin creates two Member invitations and later needs to identify one in the list. The UI-created links have the same role, creator, displayed creation minute, expiry minute and status.
- Route/state: Slug Lab Organization → Members → Invitations; A Admin, 1440×1000, Ossie Pop. A created two separate synthetic Member invitations through UI at 1:56:04 and 1:56:13; B and coordinator independently reviewed screenshots.
- Steps: create two Member invitations within the same displayed minute, open Invitations and compare the two rows; open each Revoke confirmation without confirming. Expected: each invitation can be identified before choosing an action. Actual: visible rows are indistinguishable; accessible Revoke names and confirmation text distinguish their creation seconds, but the list does not connect either invitation to an intended recipient. Neither invitation was revoked. A bulk-created same-second set also had identical accessible names, but that timing is a fixture boundary rather than a demonstrated UI creation rate.
- Evidence: E-167 (local-only), E-168 (local-only), E-169 (local-only), `desktop/project-sort-invitation-pagination-outcome.md`. Direct UI observation and screenshot review; high confidence for this same-minute pair. No claim that invitation links are intended for named recipients or that a wrong link was revoked.
- Proposal: show a stable, non-secret invitation reference at creation and consistently in the list, accessible action name and confirmation, so an Admin can record and identify the copied link without exposing its bearer URL. Consider an optional admin label only after resolving storage/privacy design; do not treat a label as a recipient authorization rule. Related: UX-021 invitation context. Future verification: two same-minute and same-second invitations, screen-reader action names, correctly targeted revoke, clipboard flows when available, both tablet widths and preservation of token secrecy.

## Subsequent six-theme visual review

The coordinator and A independently reviewed contact sheets of the same synthetic Document History across all six internal themes at 1440×1000; the search icon remains above the field in those samples (UX-010, E-150/E-153/E-156/E-159/E-162/E-165). The same synthetic Document iframe under all six publication themes retains green progress while surrounding accents change (UX-013, E-194–E-199) and repeats the screenshot-less Step message (UX-012). These are screenshot-only observations; contact sheets do not establish contrast compliance, interaction behavior or other layouts.

## Demo Guide position

### UX-029 — A simple Guide coordinate displays a long floating-point value

- Category: input clarity / polish. Severity: Low: the Guide remains positioned, but a simple entered value becomes hard to read and appears unexpectedly changed. No meaningful geometry drift was established. Effort: small display-formatting change with precision safeguards.
- Task/impact: an author enters an exact Guide position and revisits it after saving; the narrow Y field displays an unnecessarily long decimal.
- Route/state: B Demo `01M61Y8MD447Z5PZ9D6Z0424Y5`, Guide position inspector; B Owner, 1440×1000, Ossie Pop. B drove and repeated; A and coordinator independently reviewed the screenshot.
- Steps: set X to 45 and Y to 55, Apply, reload; repeat after changing Y to 50 and back to 55. Expected: a concise representation of the chosen coordinate. Actual: the Y input value is `55.00000000000001` each time, visually clipped in its field; X shows `45`. The Guide position appeared preserved. B restored original Guide settings after the test.
- Evidence: B-EV-267 (local-only), B-EV-268 (local-only), B-EV-270 (local-only), `desktop/demo-guide-precision-independent-review.md`. Exact value from B's input inspection; screenshot shows the clipped prefix. High confidence in display behavior for this value, no geometry failure asserted.
- Proposal: display a concise equivalent such as `55` or `55.0` without silently altering stored geometry or discarding supported precision; preserve at least the advertised 0.1% Shift+Arrow step and valid user input. Related: inspector readability UX-020. Future verification: 55, fractional and boundary coordinates, keyboard increments, reload and actual geometry, both tablet widths.

### Subsequent tablet and sibling observations — UX-002

At 1024×768 and 768×1024, A observed the Projects selected Status and Sort labels truncated (TAB-A-E016/TAB-A-E041). In B’s 1024×768 Shared Links, the Content type control abbreviates “Documents & Demos” while the result summary spells it out (B-TE-011); at 768×1024 the stacked control displays the full value. B exercised filtering separately; no interaction failure or touch claim is inferred. Include Shared Links and both tablet widths in TASK-002.

### Subsequent tablet Media theme observation — UX-002

B captured populated and no-match Media Library states at 1024×768 and 768×1024 in all six saved Internal presets (B-TMM-E001–E030). The selected “Recently added” Sort value was visibly ellipsized in both states for Ossie Pop, Confetti, Midnight Signal and Quiet Current at both widths, and for Citrus Field at portrait; it fit for Citrus Field at landscape and Atelier at both widths. A independently reviewed all 24 contexts and Sort crops, not the theme-save sequence. This is a static visual sibling, not evidence that Sort selection, touch, speech or contrast fails. Include Media Library and these theme/width cases in TASK-002.

### Subsequent tablet Shared Links theme observation — UX-002

B captured populated and no-match Shared Links at both tablet widths in all six Internal presets (B-TSL-E001–E031). At 1024×768 the selected “Documents & Demos” Content type was visibly ellipsized in every theme and both states; Quiet Current also truncated “All statuses” and “Newest first”. At 768×1024 the three values were fully visible in the captured states. A independently reviewed all 24 contexts and restoration records, not the theme-save sequence. This is a static visual sibling, not a selection, touch, speech or contrast result. Include the three Shared Links values and both states in TASK-002.

## Document Contents keyboard navigation

### UX-030 — Nested list rows create duplicate Tab stops

- Category: keyboard accessibility / navigation. Severity: Low: the dialog remains operable and focus remains contained, but reverse traversal adds redundant stops for repeated rows. Effort: assess the shared roving-list and nested action implementation; severity is not an implementation estimate.
- Task and impact: a keyboard user moves backward through Draft Contents to select a Section or Step. The focused child button and its focusable parent list item receive consecutive Shift+Tab stops with the same visible row label, increasing the number of stops and making the focused action less predictable.
- Route/state: Document editor → Draft Contents; C, Gamma Project Owner, one-Step synthetic Document `01M61Z7228SFD70FXF3274JZWA`; 1024×768 and 768×1024 CSS, Ossie Pop. B independently reproduced with a separate owned Document at both widths.
- Steps: open Draft Contents; Tab forward through the rows to Close; press Shift+Tab repeatedly. Observe the Step button, then the containing `role=listitem` DIV with the same Step label as consecutive focused elements. Continue backward: equivalent duplicate stops appear for other rows. B pressed Enter on the parent and opened the same Step details.
- Expected: reverse traversal reaches each actionable row predictably without an additional same-label stop, while arrow-key list navigation and activation remain available. Actual: reverse Tab reaches both the nested Button and its focusable parent for a row. Focus stayed inside the dialog in the sampled sequences; Escape returned focus to Open Contents.
- Evidence: E-373 records both C focus sequences; E-374/E-375 show consecutive focus rings for the same Step in portrait, and E-376 describes the procedure. B-TE-064–073 and B-TE-996 record B's independent tablet reproduction and parent Enter activation. This is direct keyboard and DOM-focus observation, high confidence for the two tested Documents and tablet widths. At this tablet checkpoint, screen-reader announcements, desktop widths and other lists had not been established; the later desktop observation is recorded below.
- Proposal: coordinate the roving row and nested button tab stops so each row has one predictable sequential focus stop in both directions, retaining Up/Down and Home/End navigation, Enter activation, visible focus, dialog containment and Escape return. Review equivalent Contents and picker lists before choosing a shared fix; do not remove functional actions.
- Related: no confirmed focus-trap failure. Future verification: repeat forward and reverse traversal on Documents with one and many rows, both desktop and tablet widths, keyboard-only activation and a screen reader; check sibling roving lists and relevant themes.

### Subsequent tablet Deleted Projects observation — UX-007

At 1024×768 and 768×1024, C selected Deleted Projects in Gamma with zero deleted Projects; the recovery collection also showed no main pagination or page-size control (E-387/E-394). Selecting Shared with me on the active collection likewise showed zero and omitted pagination (E-390/E-397). These extend the same zero-result convention issue; each filter option itself worked in this sample. TASK-007 should include Deleted Projects when reviewing the shared pattern.

### Subsequent Demo Capture handoff observation — UX-004

B's portal-only Capture handoff for an empty Demo Chapter similarly says “Workflow · at the start, at the end. Preparation only. Recording has not started.” (B-EV-417/B-EV-418). This repeats the two boundaries for the one available position, as in the first-Step proposal. Use “Workflow · as the first Screen. Preparation only. Recording has not started.” with the actual Chapter name; preserve accurate positions in nonempty Chapters and keep the explicit preparation/recording distinction. No installed-extension action or recording was tested.

### Subsequent desktop inline Contents observation — UX-030

C directly focused the Step button in the inline Contents list and pressed Shift+Tab once at 1440×1000 and 1280×800; focus moved to the same-label parent `role=listitem` at both widths (E-409–E-413). This extends the observed duplicate stop beyond the tablet dialog. It does not establish a full desktop keyboard journey or screen-reader speech.

## Invitation recovery copy

### UX-031 — Invitation recovery repeats guidance and retains a question after revocation

- Category: administrative copy / state clarity. Severity: Low: the correct next action and current status remain visible, but repeated instructions add reading and the resolved dialog still sounds like a pending decision. No functional or authorization failure was observed. Effort: small copy/state presentation change.
- Task/impact: an Admin checks an unconfirmed invitation creation, then checks an unconfirmed revocation. The recovered creation result repeats that its URL cannot be retrieved and it should be revoked before replacement; the revoke dialog continues to ask “Revoke Member invitation?” after showing “Current status: revoked” and only Close.
- Route/state: Gamma → Members → Invitations; C Admin, 1280×800 CSS DPR 1, Ossie Pop; synthetic Member invitation `01M62BNDXB7SG10T0Z0QKDF60Y`. C drove; A and B independently reviewed screenshots.
- Steps: simulate a lost creation response after the server commits and select Check creation status; inspect the recovered Ready result. Open its Revoke review, simulate a lost revocation response after commit, select Check invitation status and inspect the resolved dialog. Expected: give the replacement instruction once and identify the resolved dialog as a status. Actual: the same instruction appears in two paragraphs, and the resolved dialog retains the question-form heading.
- Evidence: E-424 and E-426 show the copy; E-427 records the scoped client-side simulation and owner GETs. A/B's independent screenshot-only judgments are in `desktop/invitation-response-loss-independent-review.md` and `reviewer-b/invitation-response-loss-independent-review.md`. High confidence in the displayed copy for this one Ready-to-Revoked sequence; screenshots alone do not establish the request sequence. No physical network failure or other invitation state is inferred.
- Proposal: consolidate the recovered result to “This invitation is ready, but its link can no longer be retrieved. Revoke it before creating a replacement.” Retain the non-secret invitation reference, role and expiration. Use a neutral “Invitation status” heading when the revocation check resolves; retain “Current status: revoked” and Close, without attributing who revoked it. Related: UX-001 and UX-011 concern redundant text on other surfaces; UX-017 concerns a contradictory Undo status, not this resolved heading.
- Future verification: Ready, revoked, expired and already-used outcomes, pending and failure states, no retrievable bearer URL, correct revoke targeting, keyboard/focus behavior and both tablet widths.


### Subsequent tablet Demo and image chooser observations — UX-030 and UX-010

At 1024×768 and 768×1024, B's keyboard-only Demo editor journey reached the focusable Draft details list-item parent and its same-label nested button on consecutive forward Tab stops. In the Project image chooser, forward Tab likewise reached an image list-item parent and its nested same-label button; Enter on the parent selected the image. The sampled Add Screen dialog wrapped focus, and Escape from the chooser returned focus to Add Screen without inserting content (B-TE-074–088). The parent and child each matched `:focus-visible`; on the Demo outline child the captured indicator is a thin purple lower edge, while the parent has a rectangular outline. C independently inspected the contextual screenshots; the key sequence and DOM attributes are B's direct observations. This extends UX-030 to forward traversal and these sibling lists; it does not establish a focus trap, screen-reader speech, or all chooser paths.

A subsequent 1024×768 keyboard journey through a separate Demo recorded paired reverse Tab stops on sampled outline rows (B-DME-005/B-DME-006), consistent with UX-030. The trace and key sequence are driver observations; A and C independently inspected the contextual screenshots. No screen-reader speech or focus trap is established.

The image chooser's magnifier sits above its search field at both widths (B-TE-080/B-TE-083), visually extending UX-010. B also captured the populated chooser with Media type open in all six saved internal presets at both widths; the same alignment appears in all 12 images (B-THE-001–B-THE-012). A independently inspected those images. These samples do not verify menu selection, contrast or touch. No search malfunction is inferred. Include the chooser in TASK-010 and the Demo outline and image chooser in TASK-030.

### Subsequent tablet Project search observation — UX-030

A repeated a keyboard Project search twice at each tablet width. In all four trials, Tab reached the matching result's `role=listitem` parent and its nested button as consecutive stops; Enter on the button opened the saved Document (A-TSK-E001–E013). B independently reviewed the screenshots, driver and focus trace, not a replay. Escape returned to Search this project; after selection, the same trigger was focus-visible at the 700 ms sample. Earlier exploratory navigation briefly sampled the destination heading, so intermediate timing and screen-reader speech remain unknown. Treat the destination focus choice as an investigation rather than a demonstrated trap or categorical accessibility failure. Include Project search in TASK-030.

## Document and Demo receipt-dependent readiness

### UX-032 — Disabled cover guidance does not identify a pending readiness check

- Category: loading feedback / task clarity. Severity: Low: the Draft remains visible and the cover control becomes available after the held reads resolve, but the author cannot tell which of several listed conditions is still pending. No lost edit, incorrect authorization or definite contradiction is shown. Effort: distinguish reliable readiness states and share accurate copy among affected controls.
- Task/impact: an author enters an already loaded saved Document or Demo and wants to choose a cover while receipt checks are pending. The editor says “All changes saved,” while the disabled cover action says “Wait until the Draft is connected and saved and other actions are complete.” It does not say that a readiness check is still pending or identify the active blocker.
- Route/state: Gamma Project Page 001, synthetic Document `01M61Z7228SFD70FXF3274JZWA`, C Owner, 1440×1000 CSS DPR 1, Ossie Pop. C twice held exact successful Document receipt GET responses after they reached a task-page wrapper; the preloaded Draft and its live connection were not held. After release, Choose cover became enabled and the generic explanation disappeared. A independently reviewed the Document screenshots and source context. A also repeated the same controlled hold twice in an existing saved Alpha Demo; C independently inspected all four Demo screenshots.
- Steps: open the saved Document, hold delivery of its content receipt GETs, choose Edit Document, and inspect the cover area while the hold is active; release and inspect again. Expected: while a control is unavailable, give a truthful indication of the active pending state when known. Actual: saved status and a generic list of possible prerequisites are shown together, without identifying the pending readiness check.
- Evidence: E-479/E-481 show the held states; E-480/E-482 show the enabled control after release; E-483 records method and limits; `desktop/document-receipt-loading-independent-review.md` records A's screenshot-only judgment. DESK-E226–DESK-E230 and `coordinator-demo-receipt-review.md` document and independently review the corresponding Demo states. Source inspection shows readiness includes authority confirmation, connection, sync and other conditions, but does not establish which predicate alone disabled every control in these captures. High confidence in the displayed copy and scoped repeated observation; actual network delay, denied access, cold entry and screen-reader announcements were not tested.
- Proposal: when the application can reliably distinguish a pending readiness check, use a neutral state-specific message such as “Checking whether cover changes are available.” Keep the existing separate explanations for disconnected, unsaved, conflicting or denied states and do not promise that the control will become available. Apply equivalent truthful handling to icon and metadata controls only where their actual state supports it; retain all authorization checks and disabled behavior.
- Related: UX-017 concerns stale Undo feedback; UX-009 concerns Project Settings navigation. Future verification: Document and Demo pending and failed receipt checks, other blockers alone and combined, ready and denied states, keyboard and screen-reader announcement, both tablet widths and relevant themes.

## Export ready action visibility

### UX-033 — Prepared HTML Download starts below the visible dialog body

- Category: layout / task clarity. Severity: Low: the ready heading is visible but the next action is initially outside the visible dialog body. Programmatic focus brought the Download button into view; no failed export or focus trap was established. Effort: adjust ready-state layout or scroll behavior while retaining access to the full configuration.
- Task/impact: after an author prepares a portable HTML export, the dialog says the file is ready while the Download action is below the fixed Done footer and initially outside the displayed region. The author may need to discover that more dialog content remains below.
- Route/state: Gamma synthetic published Document `01M61Z7228SFD70FXF3274JZWA`, C Owner, 1440×1000 CSS DPR 1, Ossie Pop. Two sequential preparations: one with a controlled response hold and one ordinary response. In the ordinary run the action started at y=989 in a 1000-pixel viewport while the dialog body was scrolled to 320 of 490 possible pixels; focus moved it to y=819.
- Steps: Share → Export, select HTML, prepare the file and inspect the ready panel before further interaction. Expected: the ready status and next action are immediately visible together. Actual: only the ready heading is visible above the fixed footer; the Download action is below the displayed area. Programmatic focus brings the button into view without activating it. A separate held-preparation keyboard journey brought Cancel into view by Tab (E-486).
- Evidence: E-485 and E-489 show the two ready states; E-490 shows the Download control after programmatic focus; E-491 records geometry and limitations. B independently reviewed the screenshot states in `reviewer-b/controlled-export-independent-review.md`. High confidence in the visible initial layout and measured position in this sample. Screenshots and DOM geometry do not establish an inaccessible action, pointer/touch failure, server cancellation, or the behavior of all export formats and viewport sizes. Related: UX-025 also concerns actions outside the initially visible area, on a different surface.
- Proposal: ensure the ready status and primary Download action are visible together when preparation finishes, without unexpectedly stealing focus or hiding relevant settings. Check the pending status and Cancel action as a related layout, with keyboard focus, pointer scrolling, screen readers, PDF/Markdown and both tablet widths.

### Subsequent 200% Demo review layout — UX-033

At genuine Chromium 200% Page zoom with a 1024×768 emulated output viewport (512×384 effective CSS viewport), the initially opened Demo publication review displayed its heading, description and persistent footer while the issue card began below the visible scroll region (A-ZA-E007/A-ZA-E009, A-ZA-E016–E021). Tab moved focus to Review Finish navigation and scrolled that action into view, so the sampled keyboard path completed; the top of the issue text was clipped in that focused capture. At the portrait-sized output the beginning of the card was visible. B independently reviewed screenshots and trace, not a replay. This is a narrow visual/task-clarity judgment, not a focus trap, failed validation or screen-reader conclusion. At short effective heights, reflow or compact the footer so the issue summary and a corrective action are visible where space permits, with every review action reachable and no forced focus; verify scroll, keyboard, touch and screen-reader behavior across heights and zoom levels.

### Subsequent 200% Create Project validation — UX-033

At genuine Chromium 200% Page zoom with a 1024×768 emulated output, a blank Create Project submission focused the invalid Project name input at the top of the visible dialog while its visible label was above the viewport. The inline error still named the field. A separate isolated browser session repeated the result after both blank and corrected-slug submissions; its recorded geometry placed the label at about −29.6 CSS px, the dialog top at 19.2 and input at 21.3 (A-ZPV-E001–E027). B independently reviewed the screenshots and records, not a replay. This is a scoped visual orientation judgment, not inaccessible naming, a focus trap, failed validation or a screen-reader conclusion. Keep the focused field’s visible label and error together when validation scrolls it into view, where space permits, without changing correct focus or field associations. Verify other heights, keyboard, screen readers and relevant forms.

### Subsequent 200% Document metadata validation — UX-033

At genuine Chromium 200% Page zoom, an A-owned synthetic Document metadata proposal with invalid language and tags focused the Language input after validation. At emulated 1440×1000, 1024×768 and 768×1024 outputs, the input was visible while its visual label was above the inspector's visible scroll region. In a separate landscape repetition, the error also extended below that region: the trace records region y=196–306 CSS px, label y=159.6–179.1, input y=229.1–273.1 and error y=280.1–314.9 (A-ZMD-E001–E028). The error names the language tag. Invalid proposals were discarded and scoped saved-Draft reads matched revision 2 baseline. B independently inspected three invalid captures and both traces/drivers, not a replay or independent read. This is a visual orientation concern, not proof of missing accessible naming, unreachable content, failed validation or screen-reader failure. Keep the focused field's visible label and error together where space permits, preserving valid semantics and scrolling; verify genuine zoom, other heights, keyboard and assistive technology.

A subsequent 200% keyboard metadata journey from an already-open editor reached and saved a temporary language, then restored the original Draft at both emulated tablet outputs (A-ZKM-E001–E022). The focused Language field was visible while its label was above the scrolled inspector in both captures. B independently reviewed selected captures and trace, not a replay. The test used automated text insertion and does not establish a complete keyboard-only entry journey, inaccessible naming, inability to scroll or actual screen-reader behavior.

A later tablet History restore review with differing current and requested Summaries showed the comparison at 1024×768 while the action row was below the initial screenshot viewport (A-THR-E001–E020); its shorter unchanged-Draft review showed the actions, and Restore was subsequently activated successfully. At 768×1024 the action row was visible. B independently reviewed selected images and the record, not a replay. This extends the short-height orientation concern to one History dialog without demonstrating an unreachable action, failed restore, focus trap or screen-reader failure.

A portrait-tablet Publication PDF ready capture likewise showed the ready heading while Download was below the visible scrolled region (B-TPP-E001–E025). A later browser automation download succeeded, but intermediate scrolling was not captured. A independently reviewed screenshots and the downloaded PDFs without UI replay. This is another scoped UX-033 visual orientation observation, not proof of an inaccessible or failed Download.

Two tablet stale saved-Draft export reviews similarly placed the disabled Prepare PDF action at the bottom of the scrollable body while the changed-source explanation and recovery action were above the visible region (B-STE-E001–E018). Programmatic scrolling exposed the explanation and recovery; accepting the portrait current Draft and downloading HTML succeeded, with the selected revision's marker in the ZIP. A independently reviewed the screenshots, records and ZIP without UI replay. This is a short-height orientation judgment, not proof of an inaccessible action or failed export; one initial offscreen automation click did not change state and its cause is unknown.

## Initial collection-read errors

### UX-034 — Initial list errors describe an unspecified result

- Category: copy / recovery clarity. Severity: Low: a contextual Retry action is available and succeeded in both sampled simulated failures, but “result” does not identify the list that failed to load and can suggest an uncertain write. Effort: provide context-specific copy for these initial read failures while preserving other error semantics.
- Task/impact: an administrator opens Invitations or an author opens the Project image chooser; the initial collection read is interrupted. Each shows “The connection ended before we could confirm the result.” with a specific Retry button, but the message does not state what could not be loaded.
- Route/state: Alpha Invitations, A Admin, 1440×1000; B synthetic Demo Project image chooser, B Admin, 768×1024; Ossie Pop. Each driver used a scoped browser abort for one collection read and then removed the route before Retry. The picker additionally used a controlled hold to capture its pending state. No invitation or Demo content was changed.
- Steps: abort the initial Invitations or Project media collection request, inspect the alert and Retry, remove the abort and select Retry. Expected: name the collection that failed to load and offer recovery. Actual: both use the same generic “confirm the result” text; each Retry names its collection and restored the list in the recorded run. This does not demonstrate failed Retry, a real outage, or an uncertain mutation.
- Evidence: DESK-E231–DESK-E233 and B-PKE-001–B-PKE-004; `reviewer-b/invitation-initial-failure-independent-review.md` and `desktop/b-tablet-picker-retry-independent-review.md` independently compare the visible states. High confidence in displayed copy; request timing and interactions are driver-attributed.
- Proposal: for a failed initial Invitations read use “Couldn't load invitations. Try again.”; for the Project image chooser use “Couldn't load Project media. Try again.” Retain the existing contextual Retry controls and distinct uncertain-write messages where a mutation really may have committed. Related: UX-031 covers invitation mutation recovery, which needs different wording. Recheck initial and refreshed list failures, actual HTTP/network failures, permissions, error announcements, focus and both tablet widths.

A later 768×1024 Demo History initial-read abort showed the same generic “confirm the result” wording, while the page heading and Retry history button did identify the collection; the retry returned 47 saved changes after a controlled hold (B-DHR-E001–E004). A and C independently inspected the images. This is a copy judgment for one simulated read failure, not a failed retry or uncertain mutation. For this surface, consider “Couldn’t load Demo history. Try again.”

A separate 768×1024 initial Media Library read abort displayed “We couldn't show your media” and Retry loading, but also repeated “The connection ended before we could confirm the result.” Retry restored the populated list after the abort was removed (B-MLH-E006–E007, B-MLH-E011–E012). The heading already names the failed collection, so REMOVE the generic sentence for this initial read and retain the heading and Retry. This is a copy judgment, not a failed Retry or evidence of a natural outage. Desktop and tablet held successful responses were also observed separately; thumbnail completion and actual announcement were not established.

## Reviewed Document preview loading

### UX-035 — Some saved and reviewed views load into mostly blank panels

- Category: loading feedback / visual orientation. Severity: Low: a truthful loading message and Back control remain visible and the reader appeared after each held response was released. The empty area gives little indication of the layout that will appear. This is a visual usability judgment, not a demonstrated failed load or measured layout shift. Effort: small reusable neutral reader placeholder, subject to responsive and accessibility review.
- Task/impact: an author previews the reviewed private Document while its current publication appearance is being confirmed. During a slow or controlled appearance response, the reader shows “Loading current publication appearance…” and Back to editor above an otherwise blank area; after release it shows a title, mode controls, Contents, Step and navigation.
- Route/state: Gamma synthetic Document `01M61Z7228SFD70FXF3274JZWA`, C Owner, 1440×1000 CSS DPR 1, Ossie Pop. Twice the task-page wrapper forwarded and held the exact successful appearance GET response, then released it. No publication or Document edit occurred.
- Steps: open Edit → Review & publish → Preview reviewed copy while holding delivery of the successful current-appearance response. Expected: preserve truthful loading feedback and give a neutral indication of the forthcoming reader structure. Actual: only the status line and persistent header/Back control are visible until release; the ready reader appears afterward.
- Evidence: E-497/E-499 show the two held views, E-498/E-500 the ready views, E-501 the method, and `reviewer-b/reviewed-preview-loading-independent-review.md` the independent screenshot review. High confidence in the visible state and scoped repetition; the judgment is subjective. Natural duration, first frame, actual screen-reader speech, layout-shift measurement, other readers, errors, themes and widths were not tested.
- Proposal: retain the current status, `aria-busy`, branding and working Back control. Add decorative neutral placeholders for a title/summary, mode controls, Contents rail and main reading card; collapse the rail appropriately on narrow layouts. Do not show fabricated Document text or controls as interactive, expose content before authorization, move focus automatically, or enforce a minimum delay. Recheck ready, empty, denied, failure/Retry and fast-load transitions, reduced motion, screen-reader announcement and both tablet widths. Related: UX-032 concerns disabled Draft cover guidance, a separate readiness state.

For a concrete starting specification, reserve the existing reader grid rather than shifting the header: use decorative title and summary bars up to 300×32 and 360×16 CSS px, two 80×44 mode placeholders, a 256×180 Contents-rail block and a flexible main card with a 180 px minimum height. At narrower widths, stack the rail above the card and cap each block at the available width. For the saved Demo view, reserve a two-line title (bars up to 280×30), an action area up to 320×160 and a flexible content area at least 240 px high; stack the title and action area when they cannot fit. These dimensions are proposed starting targets informed by the captured layouts, not measured requirements or a prediction of private content. Keep placeholders static, decorative and token-based in all six themes, with the same static presentation under reduced motion. Validate the actual responsive layouts and layout shift before settling dimensions.

A related saved-view sample appeared in a fresh B session at 768×1024: while one successful Demo content response was held, a large bordered panel showed “Loading saved Draft…” with no content-shaped placeholder; after release the saved Demo inspection view appeared (B-DCE-001–B-DCE-003). A independently reviewed the images in `desktop/b-tablet-demo-cold-independent-review.md`. This is a separate saved-view layout, not evidence about collaborative editor initialization or natural timing. Apply the same neutral orientation principle only after designing placeholders for that view's title/actions and content area; preserve the status and avoid fake content or unauthorized disclosure. Include both views in TASK-035.


## Media thumbnail recovery

### UX-036 — An unavailable thumbnail provides no visible recovery guidance

- Category: error recovery / task clarity. Severity: Low: the asset metadata remains visible and reloading restored the preview in this one simulated failure, but the card does not tell the author how to retry. No asset loss, broken original, or permanent failure is established. Effort: add an accessible recovery action or clear guidance without weakening media authorization.
- Task/impact: an author browses Media Library and a thumbnail request is interrupted. The card shows “Preview unavailable” beside the filename and metadata, but no visible Retry or recovery instruction; the thumbnail is useful for identifying the image.
- Route/state: Alpha Boundary Project `01M61YBNGTSBXMNT8TKZYQJV4M`, synthetic 64×64 PNG `01M627BCEE71GT007BFW8GAFDQ`, A Owner, 1440×1000 CSS DPR 1, Ossie Pop. A aborted only this asset's thumbnail request; after removing the route, a page reload showed the thumbnail again. B independently reviewed both contextual screenshots; C also inspected them.
- Steps: open Media Library with the specific thumbnail request aborted, inspect the failed asset card, remove the abort and reload the page. Expected: identify an available recovery path for the unavailable preview. Actual: “Preview unavailable” appears without visible guidance; reload restored the thumbnail. In a follow-up, the card remained unavailable for a measured 10 seconds after the abort was removed, then Overview → Media Library restored the image; this does not prove it can never recover automatically. A did not open the asset's detail.
- Evidence: DESK-E237–DESK-E242; `reviewer-b/thumbnail-failure-independent-review.md` and `reviewer-b/thumbnail-followup-independent-review.md` records screenshot-only review. High confidence in the visible message and absence of visible guidance for this one card; request, reload and DOM observations are A's transcript. Natural loading, other failure modes, longer automatic-recovery intervals, multiple thumbnails, screen-reader speech and other viewports remain untested.
- Proposal: keep the asset name and metadata visible and offer a clearly named, keyboard-accessible “Retry preview” action when a retry is safe; alternatively provide explicit reload guidance if an in-place retry cannot be supported. Do not nest interactive controls improperly, imply the original is lost, auto-retry indefinitely or bypass authorization. Related: UX-034 concerns list read errors with existing Retry. Recheck transient and persistent failures, successful retry, denied access, focus/announcement, multiple assets, image picker/detail siblings and desktop/tablet themes.

## Empty saved Draft guidance

### UX-037 — Empty Demos receive Document-specific instructions

- Category: copy / task clarity. Severity: Low: the correct Edit action remains visible, but a first-time author receives irrelevant content-type terms and no direct Demo Screen guidance. No editing failure was tested or inferred. Effort: tailor the shared empty-state copy to each content kind while retaining count-aware wording.
- Task/impact: an author opens a saved Demo with an empty Chapter and wants to add its first Screen. Below “No Screens in this Draft,” the page says: “1 empty Chapter saved. This blank Draft is saved. You can edit its title, summary and existing Section or Chapter labels. Documents can begin with a Text block.” The last sentence describes Documents, not the Demo being viewed. The equivalent empty Document also says “Section or Chapter,” introducing an irrelevant Demo term.
- Route/state: one existing B collaboration Demo with one empty Chapter and one existing B Lab Document with one empty Section; B Admin, 768×1024 CSS DPR 1, Ossie Pop. B observed the Demo during a cold-load check and repeated it in a fresh session, then inspected the normal-title empty Document. A independently reviewed both comparison screenshots and C inspected them.
- Steps: open a saved empty Demo and inspect its empty state; compare a saved empty Document. Expected: each state uses its own content terminology and points toward its next authoring action. Actual: both share Section/Chapter wording and the Demo displays Document-specific Text block advice.
- Evidence: B-DCE-002 and B-ECE-001–B-ECE-003; `desktop/b-empty-content-copy-independent-review.md`. High confidence in the exact visible copy for these fixtures; the editing workflow, other roles, themes and widths were not tested in this comparison. B-ECE-004 shows the separately known long-title overflow and was not used as the copy proof.
C independently created a separate empty Gamma Demo through the UI and observed the same Document-specific Text block advice at 1440×1000 (E-517/E-522), extending the scoped visual reproduction across another Project and desktop viewport.

- Proposal: for the one-Chapter example, use “1 empty Chapter saved. Open Edit Demo to add a Screen.” For the one-Section Document example, use “1 empty Section saved. Open Edit Document to add a Step or Text block.” Keep counts and singular/plural correct for zero, one and many containers; preserve any actual permissions and existing content. Related: UX-004 addresses insertion-position wording, while UX-025 covers long saved-view overflow. Recheck both empty types, varying counts, available actions, desktop/tablet widths and screen-reader reading order.

## Saved Draft and editor navigation

### UX-038 — Refresh can reopen the opposite saved or editor view

- Category: navigation / state consistency. Severity: Low: the current view remains usable and another click can return to the desired view, but refreshing can unexpectedly switch modes. No lost edit, undo loss, access violation or unsaved-work outcome was tested. Effort: keep the route's selected view synchronized with the actual view while preserving supported deep-link and capture return behavior.
- Task/impact: an author switches between the saved Demo inspection and editor, then refreshes or reopens the address. The address can still describe the prior mode, so the page returns to a view different from the one visible before refresh.
- Route/state: Gamma Page 001, synthetic Demo `01M62HETCM8SJ9RW8H832M8N2Z`, C Owner, 1440×1000 CSS DPR 1, Ossie Pop. The Demo was created through the UI, retained at revision 1 with one empty Chapter and no Screens. No editing, publication or Link creation occurred.
- Steps: create the blank Demo, select Back to saved Draft, and reload: the saved view retained `contentEdit=1` in its address and reload returned to the editor. Conversely, open the Demo from its collection without `contentEdit`, select Edit Demo and reload: the editor retained the saved-view address and reload returned to the saved view. Expected: the visible mode and its address agree, so a refresh restores the selected mode. Actual: the view is controlled locally while the existing query continues to determine the initial mode on reload.
- Evidence: E-518–E-522; `reviewer-b/c-demo-view-refresh-independent-review.md` independently assesses the four screenshot states. Screenshots show views but not the address or causality; the URL checks and actions are C's browser observations. A independently reproduced both directions with a separate Alpha Document, including an explicit editor deep link (DESK-E245–DESK-E251). B independently reproduced both directions in a separate Demo (B-VRE-001–B-VRE-006). C reviewed the contextual screenshots for both. Source inspection corroborates that initial editing uses the query and the sampled mode transitions update local state. High confidence for these clean sequential Demo and Document transitions; other browser-history sequences, other roles, unsaved work, undo state, concurrent edits and capture return were not tested.
- Additional observation: in one clean Demo sequence opened from the collection, browser Back from the editor went to the collection and Forward returned to the saved inspection view (E-523–E-526). A independently reviewed the captured states. Whether mode changes should add or replace a history entry remains a design decision; no unsaved-work or other-history claim follows.
- Proposal: synchronize the saved/editor route state whenever those mode transitions succeed, so refresh and a copied address restore the visible mode. Preserve authorization, unsaved-work safeguards, history semantics, capture return and existing supported deep links; do not reset Draft content. Related: UX-009 concerns Project Settings navigation, a different route. Verify both directions for Document and Demo, creation and collection entry, refresh, direct links, browser Back/Forward, capture return, focus and dirty/connected states at desktop and tablet widths.

## Document preview keyboard focus

### UX-039 — Closing Draft preview focuses the publishing action

- Category: keyboard accessibility / focus continuity. Severity: Low: focus remains visible and the author can navigate back to Preview, but it moves to an adjacent action the author did not invoke. No focus trap, accidental publication, unsaved-work loss or screen-reader speech was demonstrated. Effort: return focus to the original Preview control when available, with a safe fallback.
- Task/impact: a keyboard user activates Preview Document, reviews the private Draft, then returns to the editor. Instead of returning to Preview Document, focus lands on Review & publish, making the next action less predictable.
- Route/state: A's synthetic Alpha Document `01M62CAGV2Z1QS0A7HGSB82ERV`, 1440×1000 CSS, and B's separate synthetic Document at 768×1024 CSS, each Project Owner/Admin, DPR 1, Ossie Pop. A and B each used actual keyboard navigation and repeated Preview → Back twice without editing or publishing.
- Steps: Tab to Preview Document in the editor, press Enter, use keyboard navigation to Back to editor, and press Enter. Expected: focus returns to Preview Document if it remains available. Actual: in all four sampled returns, Review & publish received visible focus; Shift+Tab could reach Preview. The separate Demo preview sample returned focus to the selected Chapter heading (E-527/E-528); its entry used programmatic focus, and no defect is inferred for that Demo path.
- Evidence: DESK-E254–DESK-E260 and B-DKE-002–B-DKE-004/B-DKE-008–B-DKE-010; `desktop/b-tablet-document-keyboard-independent-review.md` documents the independent visual review. C inspected contextual screenshots. The images show outlines; key sequences and active-element checks are driver observations. High confidence in these two Document fixtures and widths; other preview entry points, focus fallbacks, browser/screen-reader behavior and touch were not tested.
- Additional observation: C twice closed the private Draft preview with Escape after keyboard activation, and focus again returned to Review & publish (E-529–E-532). This extends the same scoped issue to Escape; no accidental action or focus trap is inferred.
- Reviewed-preview baseline: twice closing a reviewed preview with Escape returned to the review dialog and visibly focused its heading (E-533–E-536); A independently reviewed the images. This is a contextual observation, not a separate defect. Other reviewed-preview close paths were not tested.
- Proposal: restore focus to the initiating Preview Document button when it still exists and is enabled; if it is unavailable, use a meaningful, visible fallback. Preserve the separate review/publish and Share return paths and avoid activating any control. Related: UX-030 concerns redundant list Tab stops, a different focus problem. Verify direct and reviewed previews, button removal/disabled states, keyboard and screen-reader announcement, desktop and both tablet widths.


### UX-040 — A Demo editor remained sync-unconfirmed after reconnect attempts

- Category: collaboration recovery / usability. Severity: Medium for the sampled session: the author could not confirm the editor connection or use guarded actions after connectivity returned, although the test does not establish lost data. Effort: investigate the connection and confirmation sequence before choosing a fix.
- Route/state: one synthetic Gamma Demo at 1024×768 CSS, C Admin, Ossie Pop, Chrome browser offline emulation. With an existing synchronized editor, C entered a synthetic Summary while offline, restored online, and clicked Reconnect & check twice. After bounded waits the editor still showed “Sync unconfirmed · Check connection” and the connection-lost notice; guarded Preview and Publish remained disabled.
- Steps: open the synthetic Demo in Edit → Draft details with an empty Summary and confirmed saved state; enable browser offline emulation, enter a synthetic Summary, wait for the unconfirmed status, restore online and activate Reconnect & check twice. The original run still showed the unconfirmed state after an additional ten seconds; exact offline command boundaries were not instrumented. Read the supported saved content before attempting a reload, then restore the original Summary and verify persistence. Expected: connection confirmation recovers without losing the edit; actual: this session remained unconfirmed even though the later saved read contained the marker.
- Evidence: E-553–E-559 document the sequence, images, DOM and saved-state reads. A same-origin saved-content GET already returned the marker at revision 2 while C’s editor remained unconfirmed; reloading and reopening showed All changes saved. The exact time of server receipt, socket lifecycle and cause are unknown. A separate A-owned Demo retained an offline marker locally and reached a saved state after online restoration and one retry (A-OFF-E001–E008); its different sequence does not reproduce C’s stalled state or establish what caused recovery. B independently reviewed the images and records. A later timed repeat on the same A-owned Demo again reached All changes saved after one retry and an approximately 29.8-second offline command-boundary interval (A-OFR-E001–E008); click causation remains unproven. A later repeat on the original Gamma Demo reached a saved state without a retry after approximately 61.44 seconds between offline/online command boundaries (A-GMR-E001–E008). Concurrent Gamma appearance saves and the longer interval confound that comparison; their effect on recovery is unknown. A subsequent clean same-Gamma repeat with approximately 23.08 seconds between offline/online command boundaries recovered on its first online sample without manual Retry (A-GMC-E001–E008). The repeat does not disprove the original observed stall or establish its cause. High confidence in the recorded single-session unconfirmed state and subsequent saved read; the cause and frequency remain unknown. No data loss, general frequency, natural outage or browser-wide failure was demonstrated.
- Proposal: make reconnect reliably re-establish collaboration and confirm the current Draft without discarding local edits; retain truthful unconfirmed status and guarded operations until confirmation. Provide a safe, explicit recovery path if retry cannot establish a connection, rather than requiring an author to guess whether reloading is safe. Related: UX-032 concerns readiness guidance, a distinct issue. Verify both successful and stalled sequences with actual persisted state, no unsaved-change loss, real network interruption, multiple roles, viewports and screen-reader announcements.


A later task-owned loopback proxy test interrupted the actual browser collaboration path for 23.490 seconds on a separate A-owned synthetic Demo; a collaboration 101 was recorded before the cut and after restoration (A-PRX-E001–E011). During the cut the editor retained its local marker and showed unconfirmed status while an independent saved-content GET remained at revision 5. The first sample about 1.2 seconds after restoration was still unconfirmed; at the later sample about 6.3 seconds after restoration the editor reported saved and the server held the marker at revision 6, without a Retry click. B independently reviewed images and logs, not a replay. The original Summary was restored and verified after reload at revision 7. This controlled proxy cut recovered in that sample; it does not disprove the original C stall, establish natural-outage behavior, exact recovery time, manual Retry causation or general frequency.

A subsequent controlled 23.437-second proxy socket cut on the original Gamma Demo remained unconfirmed at both sampled points after restoration, with independent reads still at revision 7 around 6.26 seconds; after one Retry, a later sample showed the marker saved at revision 8 (A-GPX-E001–E013). Another collaboration handshake was observed after the click. Whether Retry caused recovery and the exact recovery time are unknown. The empty Summary was restored and independently read at revision 9. The retained history observation is an operator transcription, not a raw response or replay. This controlled sample does not reproduce the original stall after two Retry attempts or establish natural-outage behavior.

### UX-041 — Search placeholders have low contrast on sampled surfaces

- Category: accessibility / text contrast. Severity: Low for this sampled field: the separate “Search projects” label remains visible, but the placeholder describing searchable content is faint. Effort: review the shared placeholder color against theme surfaces.
- Route/state: empty Projects search at 1024×768 CSS, C Gamma Admin and independently B Admin, six Internal presets, headless Chrome. The placeholder is 16px normal text. C sampled its computed 50%-alpha placeholder color over the opaque input background using an 8-bit browser canvas composite.
- Steps: in a synthetic Organization, save each Internal preset, open the empty Projects search, and record the placeholder and input computed colors, font size and opacity. Composite the foreground over its opaque input background and calculate relative-luminance contrast; restore the original appearance afterward. Expected: visible normal-text placeholder contrast meets 4.5:1; actual: five sampled themes fell below that threshold.
- Observed ratios: Ossie Pop 3.396:1, Confetti 3.181:1, Citrus Field 3.057:1, Atelier 2.934:1 and Quiet Current 2.820:1; Midnight Signal was 4.709:1. B independently recaptured Ossie Pop in its own Organization and measured 3.396:1. [W3C WCAG 2.2 contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) applies a 4.5:1 threshold to normal text, including visible placeholders. The sampled values are sufficiently far from the threshold that 8-bit quantization does not alter these comparisons.
- Evidence: E-572–E-583 and B-PC-E001–B-PC-E004 record screenshots, style chains, calculations and scope; A independently checked the six supplied calculations and B recaptured the Ossie Pop pair. High confidence in the sampled computed-color comparisons, with an independent Ossie Pop recapture. This covers one placeholder, viewport and browser; it does not establish contrast for every input, focus indicator, disabled control or surface.
- Additional observation: B independently measured the Media Library “Files and titles” placeholder at 1024×768 and 768×1024 in Ossie Pop; the same computed composite yielded 3.396:1 at both widths, and its explicit “Search media” label remained visible (B-MPC-E001–E005). A independently checked the images and calculation; this does not establish other themes or Media controls.
- Proposal: use a theme-aware placeholder foreground that reaches at least 4.5:1 against the actual input surface while preserving the explicit label and readable entered text. Review the shared Input and other consumers, including dark surfaces and alpha compositing. Verify all six themes, relevant surfaces, widths, focus/error/disabled states and actual keyboard/screen-reader behavior with fresh evidence.

## Empty Demo publication review

### UX-042 — An empty Demo shows a dependent Finish issue before a starting Screen exists

- Category: copy / task clarity. Severity: Low: the publication guard remains in place and both Review actions open the empty Chapter, but two issues point to the same first step. Effort: distinguish missing-start from reachable-Finish validation without weakening either guard.
- Task/impact: an author reviews a Demo with one empty Chapter and zero Screens. The review lists “The first Chapter needs a Screen to start the Demo.” and “The Demo’s starting Screen needs a path to a Guide with a Finish destination.” The second describes a dependency on a starting Screen that is not present yet.
- Route/state: synthetic Slug Lab Demo `01M622APDG3Q5J9YJTC83W6MSA`, revision 5, A Organization Admin, 1440×1000, 1024×768 and 768×1024 CSS; active theme not independently verified.
- Steps: open the empty saved Demo, select Edit Demo → Review & publish and inspect the two issues. At desktop, select Review first Chapter, reopen review and select Review Finish navigation. Expected: identify the actionable first prerequisite without repeating a dependent issue that leads to the same place. Actual: both issue cards appear; each reviewed action returns to the empty Workflow Chapter, and no Publish action is offered in the sampled dialog.
- Evidence: A-EDR-E001–E014 include three contextual review screenshots, two after-navigation captures, interactive snapshots, sanitized driver observations and independent review. High confidence in the shown messages and bounded navigation; deferring an issue is an editorial/usability judgment, not a demonstrated failed validation or authorization. No Screen was added in this empty-Demo sample; the separate starting-Screen comparison follows.
- Proposal: when there is no starting Screen, show only the existing first-Chapter issue and its “Review first Chapter” action; defer the dependent Finish-path issue until a starting Screen exists. Keep publishing blocked and preserve validation, issue text and navigation for a real start Screen with no reachable Finish, as well as other independent destination issues. Related: UX-004 concerns repeated boundary wording, not publication validation. Future verification: zero Screens, a start with no Finish, unreachable and reachable Finish paths, independent broken destinations, desktop/tablet, keyboard and screen-reader announcements.

A later separate synthetic Roles Lab Demo with one Welcome Screen and a CTA looping to its Chapter showed one Finish-path issue and no Publish button at desktop and both tablet widths (A-DNF-E001–E014). Review Finish navigation returned to the Screen at desktop. A separate pre-existing Finish-card Demo with an existing Publication showed passed checks and offered Publish; it was not activated. B independently reviewed the images, snapshots and record. This supports retaining the real missing-Finish guard in TASK-042, not same-fixture repair, server-side authorization or all path graphs. The repair panel’s “Repair the Guide destinations” text appears in a below-fold interactive snapshot for the operator-described CTA-only fixture; its graph-specific copy is an investigation, not a confirmed additional defect.

A further same-fixture comparison changed a synthetic CTA from a Chapter loop to Finish; the prior review correctly required a fresh review, after which a ready dialog offered Publish but was not activated (A-DFR-E001–E014). C independently reviewed the images and record. The saved revision advanced from 2 to 3 and was checked after reload. This supports preserving both stale-review and reachable-Finish validation, not server-side publish authorization or all graph types.

## Private preview recovery focus

### UX-043 — Retry and direct preview start keyboard navigation at different places

- Category: keyboard usability / recovery consistency. Severity: Low: the sampled reader remains reachable and Escape returns to the review heading, but the next Tab after recovery differs from an equivalent direct load. No focus trap or screen-reader failure was demonstrated. Effort: coordinate reader-ready focus across success paths without stealing focus from a user.
- Task/impact: an author opens a private reviewed Document preview, encounters a temporary appearance-read failure, retries, and continues with the keyboard. In the sampled recovery path the next Tab reaches “Ossie home”; after a direct successful load it reaches “Finish reading”. The changing starting point can make navigation less predictable.
- Route/state: A synthetic Admin/Project Owner, Roles Lab Document `01M62CAGV2Z1QS0A7HGSB82ERV` revision 2, Ossie Pop, 1024×768 and 768×1024 CSS. Two failure/Retry and two direct-load samples per width were followed by one additional Tab/Shift+Tab comparison per path and width.
- Steps: from Review & publish, keyboard-open Preview reviewed copy while aborting the exact appearance read. After the error, Tab to Retry, remove the abort, press Enter and wait until the reader is ready. In a separate otherwise matched run, open the same preview without abort. At a 700 ms ready sample, press Tab, then Shift+Tab and Escape. Expected: equivalent ready paths provide a predictable, consistent keyboard starting point and return. Actual: Retry-ready focused the preview dialog and the next Tab reached Ossie home; direct-ready sampled BODY and the next Tab reached Finish reading. Escape returned to the review heading in all 12 trials.
- Evidence: A-PFC-E001–E047 contain 40 contextual screenshots, both drivers, focus traces, a post-run revision read and independent review. High confidence in the sampled focus/Tab sequence at these widths; the desired focus convention is a usability judgment. The drivers attribute keystrokes and request interception; screenshots alone do not prove timing. No speech, focus trap, intermediate transition or general browser behavior is established.
- Proposal: choose and apply one deliberate reader-ready focus target for both direct success and Retry, preferably a meaningful preview heading or reader landmark, without overriding focus that the user has already moved. Preserve accessible names, reader controls, Escape return to the invoking review context and permission/error guards. Related: UX-039 concerns return from a different preview path. Future verification: direct load, failure/Retry, slow response with user-moved focus, keyboard Tab/Shift+Tab/Escape, actual screen-reader announcements, desktop/tablet and relevant themes.

B independently repeated the matched keyboard comparison on a separate owned Document at both tablet widths (B-UIR-E001–E037). In all four Retry trials the next Tab reached Ossie home; all four direct-success controls reached Finish reading, and Escape returned to the review heading in every trial. A independently reviewed the 32 screenshots, trace and driver, not a replay. The direct-load reverse-Tab target differed from A’s original fixture because this Document contains a screenshot-zoom button. The repetition strengthens the scoped UX-043 observation but does not establish a focus trap, actual screen-reader speech, all intermediate timing or the intended product focus policy.

## Analytics date controls

### UX-044 — Date-picker glyphs are clipped or hard to see in some themes

- Category: visual usability. Severity: Low: date-picker affordances are less discoverable; the picker and keyboard function were not tested. Effort: adjust shared date-control spacing and theme-aware appearance while preserving existing behavior.
- Task/impact: an author filters Project Analytics by date. A clipped or low-prominence calendar glyph can make the picker harder to find.
- Route/state: B synthetic Organization Admin and Project Owner, B Project Analytics populated cohort, headless Chrome at 1024×768 and 768×1024 CSS, DPR 1, across six saved Internal presets.
- Steps: open Project Analytics with its default populated cohort and inspect the From and To inputs. Expected: both date-picker glyphs are visible and distinguishable. Actual: at 1024×768 the glyph at the right edge of each input appears clipped in Ossie Pop, Confetti and Quiet Current; Midnight Signal shows a dark glyph on a dark input with low visual prominence at both widths.
- Evidence: B-TAE-E001–E030 include all 24 populated and zero-view theme captures, operator metadata, restoration and independent image review. Five separately indexed visual observations are B-TAE-C025–C029. The zero-view screenshots are scrolled and do not establish complete date-control appearance. Confidence is limited to these screenshots; no numerical contrast measurement, date-picker function, keyboard, touch or screen-reader result is claimed.
- Proposal: give the picker affordance sufficient inline space and a theme-appropriate appearance in the shared control while preserving accessible names, typing, keyboard interaction, the picker and UTC date semantics. Verify all six themes, both widths, supported browsers, zoom and measured contrast, plus loading and error states.

## Initial collaboration wording

### UX-045 — Initial Draft connection is described as lost

- Category: copy / loading clarity. Severity: Low: waiting and guarded actions are visible, but the warning may suggest a previous connection or unsaved edit that has not occurred. Effort: distinguish initial connection from later connection loss while retaining truthful recovery.
- Task/impact: an author opens a Demo editor while its first collaboration connection is pending. The editor says “Connection lost. Changes in this page need server confirmation.” even though the sampled connection had not yet completed and no edit was made.
- Route/state: B synthetic Organization Admin/Project Owner, empty Demo `01M61ZZH0Z4FPVCA9B2NVZ4FC2`, generation 1 revision 8, 768×1024 CSS DPR 1, Ossie Pop. The exact initial collaboration handshake was held by a task-owned proxy for 8.312 seconds before forwarding.
- Steps: open the saved Demo; hold its first collaboration handshake before upstream forwarding; enter Edit Demo; inspect the waiting state; release the handshake. Expected: describe connecting while initial authorization and synchronization are pending, with appropriate recovery if connection actually fails. Actual: the waiting panel and guarded actions appear together with “Connection lost. Changes in this page need server confirmation.”; after release, HTTP 101 was recorded and the editor appeared ready.
- Evidence: B-THC-E001–E013 include the three screenshots, proxy/driver records, excluded attempts and independent review. An earlier desktop synthetic never-opening socket showed the same wording (E-547–E549). High confidence in the displayed text and controlled first-handshake state; applying different copy is a usability judgment. Neither test demonstrates a natural outage, failed Retry, missing authorization, screen-reader announcement or universal timing.
- Proposal: while the first connection remains pending, replace the warning with “Connecting to the shared Draft…”; if the attempt actually fails, use “Couldn't connect to the shared Draft. Check your connection and try again.” and retain a named Retry. Use loss and unconfirmed-change wording when an established connection is lost or actual local changes need confirmation. Preserve guarded actions, truthful state, accessibility announcements and the existing placeholders. Related: UX-040 concerns an observed stalled recovery after offline edits, a separate behavior. Verify first connection, failure, recovery, established-connection loss with and without edits, desktop/tablet, keyboard, screen-reader announcements and fast/slow responses.

## Ownership transfer recovery

### UX-046 — Refreshed ownership review retains the new Owner as a proposed Owner

- Category: usability / stale-state recovery. Severity: Low: the original stale confirmation was rejected, and selecting a different eligible person allowed recovery; the retained selection can still confuse the administrator. Effort: revalidate the proposal when the current Owner and candidates are refreshed.
- Task/impact: an administrator reviews an ownership transfer while another session transfers ownership first. After the stale review is rejected, the refreshed candidate panel still shows the new current Owner as the proposed Owner.
- Route/state: synthetic Boundary Project `01M61YBNGTSBXMNT8TKZYQJV4M`; A Alpha Admin in two separately signed-in sessions, 1440×1000 CSS DPR 1, active theme not independently verified; A Owner/D Member initially.
- Steps: in both sessions review transfer from A to D. Confirm in one; in the other submit the now-stale confirmation, then select Review current Owner. Expected: the refreshed proposal reflects current eligibility and does not retain the current Owner as the new candidate. Actual: D appears as both Current Owner and Proposed Owner; the eligible list contains A and C, not D, and Continue to review appears enabled. Selecting A and confirming restored the baseline roster.
- Evidence: A-SOR-E001–E015 include the comparison, conflict, refreshed panel, separate roster reads and independent review. The operator's passive wrapper recorded the stale POST as 409; B independently inspected screenshots and records without replay. The obsolete Continue action was not activated or submitted, so this is a visual/usability judgment, not a demonstrated invalid or unauthorized transfer. Other roles, simultaneous races, touch and screen-reader speech remain unverified.
- Proposal: after refreshing current ownership and eligible candidates, clear a selected proposal that is now the Owner or otherwise no longer eligible; disable Continue until an eligible replacement is chosen. Preserve the server's current-owner/revision validation and existing stale-conflict message. Verify eligible selection, a candidate becoming ineligible, same/different users, keyboard and screen-reader feedback, desktop/tablet and genuine concurrent conflicts.

### UX-047 — Ownership conflict repeats the same warning

- Category: copy / recovery clarity. Severity: Low: the detailed message and recovery action remain available, but two warnings repeat the same instruction. Effort: remove the redundant generic message on this conflict path.
- Task/impact: an administrator submits a stale ownership review and must understand how to recover. Two adjacent warnings both say that the Owner changed and that the current Owner must be reviewed.
- Route/state: synthetic Boundary Project ownership transfer; A Alpha Admin, 1440×1000 CSS DPR 1; after a second A session transferred ownership first. Active theme was not independently verified.
- Steps: prepare A→D in two sessions, confirm one, and submit the stale confirmation in the other. Expected: one clear conflict explanation and recovery action. Actual: “The Project Owner changed. Review the current Owner before transferring.” appears immediately before a detailed warning naming the previous and current Owners, repeating the review instruction and offering Review current Owner.
- Evidence: A-SOR-E005 and A-SOR-E010–E015 include the conflict screenshot, operator-recorded status and sequence, and B's independent screenshot review. The duplicate text is directly visible; removing it is an editorial judgment. The screenshot does not establish actual screen-reader speech, natural race frequency or other conflict states.
- Proposal: REMOVE the generic “The Project Owner changed. Review the current Owner before transferring.” warning on this path; retain the detailed previous/current Owner explanation, review instruction and Review current Owner action. Preserve a meaningful conflict announcement and server validation. Related: UX-046 covers the stale candidate selection that remains after review. Verify stale and ordinary conflicts, keyboard, screen-reader announcements and desktop/tablet layouts.

## Project membership after authority changes

### UX-048 — Stale actions rejected after authority changes lack explanation in sampled results

- Category: recovery feedback / usability. Severity: Low: the attempted addition was denied and the read-only roster remained usable, but the sampled result did not tell the former Owner why their submitted action did not complete. Effort: retain a clear, contextual result when authority changes during the flow.
- Task/impact: a former Project Owner has an Add member confirmation open while an Admin transfers ownership. The former Owner submits that stale confirmation and needs to understand whether the person was added.
- Route/state: synthetic Boundary Project; A Alpha Admin, D Alpha Member/former Project Owner, C eligible Alpha Member; 1440×1000 CSS DPR 1, active theme not independently verified.
- Steps: transfer A→D; as D review adding C; as A transfer D→A; verify D is now Member and submit D's still-open Add confirmation. Expected: reject the now-unauthorized Add and present an understandable, durable result. Actual: a passive observer recorded 403, C remained absent, and at the approximately one-second sample D's confirmation had disappeared and the read-only roster showed no visible explanation of the rejected action.
- Evidence: A-SMA-E001–E011 contain screenshots, operator-recorded status/order and separate roster reads; B independently reviewed the images and record without replay. The screenshot establishes the sampled visible state, not continuous absence of feedback: a transient earlier message or screen-reader announcement cannot be excluded. One controlled sequential case does not establish a general authorization or timing failure.
- Proposal: when an in-flight Add is denied after authority changes, keep or present a persistent contextual result such as “Couldn't add this member. Check your Project permissions and try again.” until the user can perceive or dismiss it; preserve the 403 and the read-only roster. If current authority is confirmed, more specific wording may be used. Related: UX-034 concerns initial list-read wording, while UX-046/047 concern a different ownership-conflict flow. Verify former Owner/Member, other denial causes, fast/slow responses, keyboard focus, actual screen-reader announcements and desktop/tablet layouts.

A later separate stale Settings save on the same synthetic Boundary Project produced a recorded 403 after D lost ownership. At the approximately one-second sample, read-only Settings displayed the original description and explained D's current Member role, but did not visibly explain that the submitted proposal was rejected or lost (A-SSA-E001–E011). The original name, description, slug and A Owner/D Member roster remained unchanged in scoped reads at revision 43. B independently reviewed images and records without replay. As with the Add sample, a transient intervening message or speech cannot be excluded. For this Settings path, use a contextual result such as “Couldn't save Project settings. Check your Project permissions and try again.” while preserving the 403, truthful current fields and appropriate access context.

## Public Demo screenshot loading

### UX-049 — A pending screenshot and disabled Guide lack visible explanation

- Category: loading feedback / usability judgment. Severity: Low: the Screen title, instruction and navigation context remain present, and the Guide became available after the sampled image loaded, but sighted readers have no visible explanation for the three bars or disabled Follow Guide during the hold. Effort: add concise, truthful pending guidance while preserving the existing status and guard.
- Task/impact: a reader opens the first Screen of a shared Demo while its screenshot metadata is pending. The main screenshot area is represented by three neutral bars and Follow Guide is disabled, without visible loading text or a visible explanation of that disabled action.
- Route/state: anonymous reader of retained synthetic B cross-Chapter Demo Publication/Link; 1024×768 and 768×1024 CSS, DPR 1; theme not independently verified. A task-owned loopback proxy held the successful first-Screen image metadata GET response after upstream HTTP 200 for approximately 12.6 seconds per viewport.
- Steps: open the synthetic Link in a fresh anonymous browser while holding that exact response; inspect the screenshot area and Guide control; release the response. Expected: the reader can tell that the screenshot is loading and why the Guide is unavailable. Actual: the two sampled pending views show three bars and a disabled Guide without visible loading words. The DOM records a `role=status` with `aria-label="Loading Screen screenshot"`; after release the image reported 800×450 natural dimensions and the Guide became enabled.
- Evidence: B-DSL-E001–E012 include pending, sustained and ready captures, DOM and proxy records, driver, outcome and A's independent review without replay. The images establish sampled visible appearance; attributes, timing and control states are operator-recorded. Confidence is high for the two captured states and low-to-medium for the editorial judgment. This does not establish actual screen-reader speech, natural latency, first frame, image-byte delay, a failed task or all Screens/themes. Pending and ready stills show the instruction card at different vertical positions, but do not establish equivalent scroll position, dynamic layout shift or a disrupted interaction.
- Proposal: display “Loading screenshot…” in or beside a neutral screenshot-area placeholder while the metadata is pending; preserve a single appropriate status announcement and the disabled Guide until it is genuinely ready. When the screenshot is available, replace the placeholder with the real image without a mandatory delay. Use a static, theme-token placeholder sized to the available reader region; avoid implying a specific image aspect ratio before it is known and verify layout continuity rather than claiming a measured jump. Keep valid Skip/navigation behavior and error recovery distinct. Related: UX-035 covers blank whole-reader/saved-view orientation; UX-032 covers Draft control readiness. Future verification: controlled fast and slow successful image metadata and image-byte loading, failures/retry, keyboard focus and real screen-reader announcements on desktop and both tablet widths, all relevant themes and reduced-motion settings.

## Entry keyboard focus

### UX-050 — Entry mode switches have no distinguishable focused appearance on the purple header

- Category: keyboard accessibility / visual focus. Severity: Medium: a keyboard user can still activate Sign in, but cannot see from these captures when that header control has focus. Effort: provide a contrasting focus-visible treatment on the entry header without changing its activation behavior.
- Task/impact: a new or returning user tabs from the signup page to Sign in at browser zoom 200%. The control looks the same before and during keyboard focus, making the current keyboard position difficult to identify.
- Route/state: anonymous default signup page; fresh headed Chromium on Linux, 1024×768 and 768×1024 emulated output pixels at verified native 200% Page zoom; effective inner dimensions 512×384 and 384×512 CSS pixels, DPR approximately 2. No account or fixture mutation was needed.
- Steps: open signup in a fresh profile, set and verify Page zoom 200%, then press Tab twice to focus Sign in. Compare captures before and during focus and record focus immediately before and after the focused capture. Expected: Sign in has a clearly visible focus indicator distinct from its unfocused appearance. Actual: `document.hasFocus()` and Sign in `:focus-visible` were true in the bracketing samples at both output sizes, but the focused and unfocused full-viewport images were pixel-identical. The computed solid outline and purple header background both measured `rgb(108, 77, 246)`; the underline was present in both states. Enter activated Sign in in the separate assisted-entry journey.
- Evidence: A-ZEF-E001–E009 include both screenshot pairs, before/after focus/style records, independently repeated ImageMagick pixel comparison, driver, outcome and B's independent review. A-ZEN-E001–E036 record the separate sign-in/Organization/Project/sign-out journey, in which password insertion was assisted. Confidence is high for this sampled control and environment; no result is claimed for other zoom levels, controls, browsers, physical keyboards or screen-reader speech.
- Proposal: give the header Sign in control a focus-visible outline or equivalent indicator that contrasts with the purple header and is not conveyed only by its existing underline. Prefer the shared focus convention with a context-appropriate contrasting color, preserve label and keyboard activation, and avoid changing focus on navigation. Related: UX-043 concerns focus starting point after preview Retry, a different behavior. Future verification: compare focused and unfocused states at 100% and 200%, desktop and both tablet widths, default entry styling and other applicable backgrounds; test Tab/Shift+Tab, Enter, visible focus clipping and actual assistive technology without assuming every focus control shares this failure.

A separate 100% Page zoom comparison reproduced the same invisible focus treatment at 768×1024 portrait: the active Sign in button and `:focus-visible` were confirmed before and after the focused capture, the outline matched the purple header, and focused/unfocused screenshots compared identically. At 1024×768 landscape, the sampled header was transparent over a light surface and a purple focus outline was visible; paired images differed (A-NZF-E001–E009). B independently reviewed records and images without replay. This strengthens the responsive-background explanation but does not establish every breakpoint, browser or other control.

A matching normal-zoom check entered the sign-in form and compared the sibling Create account mode switch at both tablet widths (A-NSF-E001–E009). At portrait, the focused switch and purple header had the same outline/background RGB, the bracketing focus checks were true, and 210×100 header crops compared identically; at landscape the purple outline was visible against the light surface and the crops differed. Email-field focus changed outside the crop, so only the header crop is compared. B reviewed records and images without replay. Extend the same fix and regression to both mode switches.

## Markdown export size

### UX-051 — Nonempty small exports are displayed as 0.00 MB

- Category: file-size presentation. Severity: Low: the sampled downloads succeeded and their ZIP integrity checks passed, but a zero size can suggest an empty artifact. Effort: format small nonzero sizes with an appropriate unit and precision.
- Task/impact: an author prepares a Markdown export and checks the ready panel before downloading. The displayed size reads `0.00 MB` for a file containing Document content and media.
- Route/state: B synthetic Admin/Project Owner, unpublished saved Document Draft `01M626XWSZD3YXJ5HHQTQWG4G9`, generation 1 revision 5; 1024×768 and 768×1024 CSS, DPR 1; theme not independently verified.
- Steps: open Share Document → Export, select the saved Draft and Markdown, prepare and download the file. Repeat at portrait with Source page links off, then with that option restored and Annotation captions off. Expected: each nonempty file has a size display that is distinguishable from zero. Actual: all three ready panels read `0.00 MB`; the operator-associated ZIPs were 4,452, 4,419 and 4,423 bytes and passed ZIP integrity checks.
- Evidence: B-MDO-E001–E015 include six configuration/ready screenshots, the three local ZIPs, operator records, bounded archive inspection and A's independent no-replay review. The screenshots show the display; bytes and association with the chosen options depend on operator download records and file inspection. One Draft, three option combinations and one browser were sampled; rendered Markdown fidelity, animation playback, physical touch, screen-reader speech and other formats are not established. No data loss or failed download was observed.
- Proposal: display nonzero small files in an appropriate unit and precision, for example approximately `4.3 KiB` for 4,452 bytes, while keeping the units unambiguous and applying sensible precision at larger sizes. Preserve download behavior and truthful zero-byte handling. Related: UX-018 concerns a rounded over-limit error in a different flow. Verify zero, small nonzero and values near unit/rounding boundaries, larger files, formats and desktop/tablet layouts.

## Demo duplication review

### UX-052 — A Finish-card Demo with no media cannot pass duplication review

- Category: functional blockage / recovery. Severity: Medium: an Owner cannot proceed through the normal duplicate flow for the sampled saved Demo, and Retry does not recover it. No data loss was observed; manual recreation or other alternatives were not tested.
- Task/impact: duplicate a saved Demo containing a Finish card but no image assets. The review fails even though the server returns its saved-source review successfully.
- Route/state: synthetic Gamma Project's `Audit-20261029-C Screen Access Control` Demo, generation 1/revision 2, one Finish Screen and zero media; C Owner, 1440×1000 CSS pixels, DPR 1; active theme not independently verified.
- Steps: open the Demo list, activate Duplicate Demo for the saved Finish-card Demo, and select Retry review. Expected: a valid review appears and enables Duplicate Demo. Actual: the UI says “The saved source could not be confirmed. Retry its review.” and keeps Duplicate Demo disabled. A passive response wrapper and direct owner reads recorded HTTP 200 with one Screen, one CTA and zero media. The zero-Screen, zero-media control reached a populated review with Duplicate Demo enabled, but the control was cancelled without submitting a copy.
- Evidence: C-DDR-E001–E017 contain two coordinator runs, response/state records, captures, fixture provenance, source-validator diagnostic and A's independent no-replay review. Corresponding target screenshots are byte-identical across runs and are shared visual evidence; the records establish the interaction and responses. Source inspection shows the current shared review validator rejects a Demo with Screens and zero media, and the controller uses that validator before enabling review. This explains the observed failure in the inspected source but does not establish all card combinations, mixed-media Demos, other clients or server copy behavior. Direct content-response hashes matched before/after target Retry; that is not a full side-effect audit.
- Proposal: accept structurally valid saved Demo reviews for card-only, zero-media content while continuing to validate counts, source identity, authorization and actual referenced-media availability. Do not treat the mere existence of a Screen as proof that an image must exist. Verify successful copy and independence, genuine missing-image failure, stale-source and unauthorized paths, desktop/tablet and relevant themes; retain idempotent recovery semantics.

A separate saved `Audit Gamma theme Demo` at generation 1/revision 8, identified by earlier fixture and Chapter-lifecycle records as containing one Welcome card with a Finish action, also received HTTP 200 with one Screen and zero media yet showed the same unconfirmed-source error and disabled action after Retry (C-WDR-E001–E012). The separate empty revision-9 Demo again reached enabled review; neither copy was submitted. Its current aggregate review does not itself identify the Screen type. A independently reviewed without replay; all four screenshots are byte-identical to the corresponding Finish-card captures, so the recorded driver, wrapper and responses identify the second source. Direct content-response hashes matched before/after Retry, not a full side-effect comparison. The sampled behavior extends the finding to this second fixture, not every card combination.

A subsequently independently repeated the Welcome-card review in a fresh C session with a separate harness: the source review returned 200 with one Screen and zero media but Duplicate Demo remained disabled, while the zero-Screen control reached enabled review (A-WRR-E001–E005). Both dialogs were cancelled; scoped before/after content hashes and versions matched. The new error screenshot is byte-identical to the earlier capture, so the new driver and event record establish this separate execution and target attribution. Fetch restoration equality, signout 200 and session closure were recorded. No successful copy, full side-effect comparison or other environment is implied.
