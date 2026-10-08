# Doop screen map additions

These are the screenshot-reviewed additions to [design-reference.md](design-reference.md) on the [Ossie canvas](http://localhost:4300/c/nfLcJbOMIl). The frame IDs are static visual references, not implemented behavior or settled policy. The first canvas guideline `ossie-screen-map` contains older navigation notes; use [design-coverage-ledger.md](design-coverage-ledger.md) for current coverage and open boundaries.

<!-- Canvas guideline: ossie-screen-map-2 -->

# Ossie screen map — continuation

The original `ossie-screen-map` and `/home/tm/Desktop/software/ossie/docs/design-reference.md` index prior frames. Static Doop frames specify visual/interaction targets; they do not prove implementation. Read `ossie-design-reference` for tokens, mascot, themes, and review rules.

## Reviewed Document reader frames
- Zoom: desktop `g9CmuhjSMm`, narrow `1aMBAI9-0P`; target remains visible and the image can pan.
- Slides first: desktop `pjijVdpEEa`, narrow `DXqOQ7zeQ3`.
- Slides final: desktop `vZD4Qwg99W`, narrow `qUyjYPF0ox`.
- Post-Finish completion: desktop `RLPKYhEx4k`, narrow `3ZSUBjSR_I`.

These use the original octopus, and completion art is a separate theme-swappable SVG. Every frame was screenshot reviewed. See `docs/document-reader-flow.md` and the accepted decisions for the settled mode, analytics, and public-access behavior.
## Reviewed Document publication results
- Publishing pending: desktop `C9doXOfxKd`, narrow `gGmlsWDvJc`.
- Confirmed new Publication: desktop `ha4N0EkTP8`, narrow `HHo0Q-Z9FL`.
- Definite media-read rejection: desktop `jU8bQm7Jq8`, narrow `Ox6ykoKkzA`.

These frames keep existing Links on their current immutable target and separate Publish from creating a public Link. Unknown server outcome: desktop `67YuQjcu2Y`, narrow `-EQZC0nflC`; offers status reconciliation before retry. Document/Demo deletion follows the accepted 30-day soft-delete rule. Screenshots were reviewed in both widths.
## Reviewed Document publication recovery
- Publish authority removed after review: desktop `z98k1nAnyt`, narrow `CzgmkVCe-z`; Draft editing remains authorized in this example, no new Publication is claimed.
- Return from validation Review to exact invalid field: desktop `F3L2K4Qdia`, narrow `TR_20p30PM`; Step 3 alt-text error and Step 4 media issue stay visible.

These are static design states; see `docs/distribution-flows.md` for revalidation and permission semantics. Both pairs were screenshot reviewed.
## Reviewed Demo Screen move
- Cross-Chapter move chooser: desktop `858seankQ9`, narrow `ySDG-bkfMv`.
- Confirmed saved result: desktop `looXAzcNyq`, narrow `J2mRVJ4t5u`.

The chooser compares current/new positions and names viewer navigation effects. The saved frames show the selected Screen, numbering, next-screen target, and unchanged existing Publication. Every frame was screenshot reviewed. See `docs/demo-ordering-flow.md` for the contract.
## Reviewed Demo Screen move recovery
- Saving: desktop `PUQzaJFKVK`, narrow `Ft6u9NXrYZ`.
- Definite server rejection: desktop `jJsC0pIGOs`, narrow `vSDa_2hm0n`.
- Unknown result after connection loss: desktop `VqCUWXws1F`, narrow `kE29DyvgrG`.

The old order stays visible during Save. A confirmed rejection retains the proposed destination and offers Retry. An unknown outcome withholds repeat Move and Publish until a read-only order check. All six were screenshot reviewed; `docs/demo-ordering-flow.md` defines behavior.
## Reviewed Demo Chapter reorder
- Move Explore from third to second Chapter: desktop `OcoAcG_lXC`, narrow `2Fgtvnaq5c`.
- Confirmed saved order Create → Explore → Invite: desktop `sTmhIDFSBE`, narrow `B3Y_InCcYt`.

The two Explore Screens and media/overlays remain attached. Open workspace's boundary Next target becomes Review setup; explicit Invite jumps remain attached to Invite. The first Chapter stays Create; the first Screen of that Chapter is the start Screen, including a welcome card when present. All four were screenshot reviewed; see `docs/demo-ordering-flow.md`.
## Reviewed Demo access removal
- Editor access removed: desktop `nqJz1FIyAO`, narrow `bZe-HM6-Jl`. The private Demo, capture, Project, and Organization context are hidden; generic routes and original octopus remain.
- Existing library denied frames `3DXBGZo_eP` and `YXYbNkAAHj` were corrected in place to remove private Organization/Project names and project-scoped navigation. All four were screenshot reviewed again.

Use `docs/demo-authoring-spec.md` for the permission boundary; do not infer data safety from a static frame alone.
## Reviewed Demo Chapter reorder recovery
- Saving: desktop `PrTMu_3iz1`, narrow `AK_wRPCEX9`.
- Definite server rejection: desktop `7hFROtIVok`, narrow `6VbMNolZP6`.
- Unknown result after connection loss: desktop `qA-xrXbis7`, narrow `PR8qWSHolz`.

The pending pair retains the last confirmed order and disables duplicate actions. The rejected pair shows a server-confirmed non-save and preserves the proposed position for review. The unknown pair withholds Move, Preview, and Publish until a read-only status check. Existing published links remain immutable. All six were screenshot reviewed; see `docs/demo-ordering-flow.md`.
## Reviewed Demo CTA Action and picker
- Chapter destination: desktop `6NZ5lMhQw3`, narrow `NG7kqoyXFn`.
- Invalid external URL with inline error and Publish checklist: desktop `5viLK8mchf`, narrow `B4TQVAarPn`.
- Specific Screen picker open: desktop `y7l5VcN3_f`, narrow `0_VAKTnRaE`.

The five mutually exclusive destination options, conditional target, selected/resolved target, and accessible label/style are visible where relevant. The Screen picker uses Chapter groups and a bounded search view; a static frame cannot prove virtualization or keyboard behavior. All six were screenshot reviewed.

## Reviewed Demo Project Media selection
- Project scoped selected screenshot: desktop `4Jzrb91_wR`, narrow `NS7-zlMOkG`.
- Search no matches with 18 underlying Project screenshots: desktop `6mgQbybk3i`, narrow `3LfcSXpzce`.

The selection names Chapter/position, immutable original, existing usage, and unchanged Publication. The filtered empty state retains query and filters, clears selection, and disables Add. Empty art is a separate theme-swappable SVG. All four were screenshot reviewed.
## Reviewed private Demo Draft preview
- Desktop `WmgBv00eHE`, narrow `xW2NKL9tlp`.

Both expose viewer navigation while clearly marking the Draft as private, unpublished, and excluded from public Link analytics. Return goes to the selected editor Screen. The original octopus and reduced-motion behavior are retained. Both screenshots were reviewed.
## Reviewed Demo history
- Populated saved-change list: desktop `4YR40UYOXa`, narrow `pjh4ItqHoQ`.
- Selected Chapter reorder event: desktop `W-XY1ylWNW`, narrow `ql9CZnaE85`.
- No recorded edits: desktop `qgyhMGZ28x`, narrow `C9jRh8Q2Dy`.
- Search with no matches: desktop `1APiye09io`, narrow `reHbG9Sxzu`.
- Loading: desktop `CprbbVbvrS`, narrow `cPL7dTcvBs`.
- Failed read: desktop `4OipmQKnYT`, narrow `GnXKJGQoF4`.

These are read-only Audit Event views. The selected detail lists the preserved Chapter/Screen relationship; it does not offer restore or replay. Search retains its query and shows zero matches separately from the 42 saved changes. Failed reads do not imply a changed Draft. Existing Publications remain separate. All twelve frames were screenshot reviewed. See `docs/demo-authoring-spec.md` and `docs/document-history-flow.md` for analogous behavior.
## Reviewed Demo publication review
- Ready to Publish: desktop `jHZwFWcjK8`, narrow `IqUDOGRJ45`.
- Validation blockers: desktop `XbmBsMZM_J`, narrow `jvh7Dg-yyS`.

The ready state names the Demo, seven Screens, three Chapters, seven available Project screenshots, saved Draft, and theme/font snapshot. It explains that Publish creates an immutable Publication, not a public Link, and existing Links retain their target. Blockers link to the exact hotspot, CTA, and Screen media while Publish is disabled. All four frames were screenshot reviewed. Static frames do not prove validation or authorization.
## Reviewed Demo publication outcomes
- Pending: desktop `boX9UcyrH1`, narrow `tgSjybX6po`.
- Confirmed new Publication: desktop `JSuAFsBcgd`, narrow `rFQ9h4-zT9`.
- Definite Project Media read failure: desktop `JeNDpZmoCB`, narrow `hTbz-TuXsN`.
- Unknown result after connection loss: desktop `8HEdL6YYo7`, narrow `NMsWQV9NFE`.

Pending blocks duplicate Publish. Confirmed success identifies the immutable copy and explicit Share next action without creating a public Link. Definite rejection returns to Screen 5's Media Asset and states that no new Publication or Link exists. Unknown outcome withholds repeat Publish until read-only status reconciliation. Existing Links keep their current Publication throughout. All eight were screenshot reviewed.
## Reviewed Demo Screen deletion
- Named confirmation: desktop `kAD5e9jhor` (decorative eyebrow removed in place), narrow `GUpmlRtI4F`.
- Pending save: desktop `xFqbnpAD9P`, narrow `C3xL77CMen`.
- Confirmed saved deletion: desktop `xu-vxQIdIx`, narrow `-t9Ct4cTrk`.
- Definite server rejection: desktop `7pfTrT3Jbc`, narrow `iNMDqsjM5T`.
- Unknown outcome after connection loss: desktop `rgva-oc6ve`, narrow `Fb3uQ7LZXJ`.

The confirmation names Screen 2, two inbound Guide/CTA destinations, the retained Project screenshot, and unchanged existing Publications. Pending retains last confirmed order and prevents duplicate deletion. Confirmed success shows the five-Screen order, selects the successor, and blocks Publish until both routes are repaired. Definite failure keeps six Screens; unknown outcome requires read-only reconciliation before edits or Publish. All states were screenshot reviewed.
## Reviewed Demo Link creation
- Valid form: desktop `avxxEkcyT9`, narrow `8C0-61b_yd`.
- Invalid name and past expiry: desktop `RJtvbGsgNY`, narrow `v6A4W9sMG2`.
- Pending request: desktop `U3WmQNp6GX`, narrow `4HuzNk-yz9`.
- Confirmed created Link: desktop `VAPotfIfPe`, narrow `oRcl12IRSQ`.
- Definite server rejection: desktop `eWdLWaTeVP`, narrow `B3A9yVtLWR`.
- Unknown result after connection loss: desktop `6QgFFfldKJ`, narrow `u_rTTCRK2k`.

These twelve 1280×800 desktop and 390×844 narrow frames were re-opened and screenshot reviewed against the settled rules. The valid, invalid, pending, and rejected forms show an editable suggested `onboarding-walkthrough` slug, its Project-unique scope, and a synthetic URL in the `org-slug/project-slug/share/link-slug` shape. They have no tracking toggle. The Link targets the seven-Screen immutable Demo Publication, with an internal name, Public-only audience and optional expiry. Invalid fields retain input; pending blocks duplicate submission; definite rejection preserves values; unknown outcome requires a read-only status check before retry. Confirmed creation shows the actual-shaped public URL and zero per-Link views. Narrow forms retain the Publication summary while omitting a duplicate Publication field. The slug is a public route, not a secret token; implementation must enforce Project uniqueness and never reuse a revoked/expired slug.
## Reviewed Link copy feedback
- Clipboard success: desktop `T81-VG9VDr`, narrow `HHSYOsugdq`.
- Clipboard denied: desktop `od6GZMdDJ5`, narrow `qAZD6AgsvA`.

Success follows a confirmed Copy action; denied leaves the active Link and selectable full synthetic URL intact with manual copy guidance. All four frames now show `fact-book/product-tour/share/onboarding-walkthrough` and explain that a readable slug is public, not a secret token. No Link settings or analytics change. All four frames were re-rendered and screenshot reviewed after this correction.
## Reviewed Link revocation
- Named destructive confirmation: desktop `o5Gk6UvNga`, narrow `RXavmjHtc9`.
- Pending revocation: desktop `S_uRvmsOVK`, narrow `IIBbQ605mh`.
- Confirmed revoked: desktop `sTwGXkddmY`, narrow `k9dU-jYU_O`.
- Definite server rejection: desktop `QHwb_yP5c4`, narrow `aMm2gseqYX`.
- Unknown result after connection loss: desktop `X92E6XlJi1`, narrow `eZvU-ZD5DR`.

The confirmation explains that readers and embeds using this Link become unavailable after success, while the immutable Demo and other Links remain. Pending/unknown do not claim access has ended and prohibit a blind repeat; the desktop list says Last confirmed Active. Confirmed success shows Revoked in the list; a new Link with a new never-reused slug is needed to share again. Definite rejection leaves the Link Active. Authorized Project users retain the revoked Link's analytics until Project purge. The confirmation and result now name readable public-address/slug behavior. All ten revocation frames were inspected for stale token wording; none remains. Their state composition was screenshot reviewed, and confirmation/result were re-rendered after the copy change.
## Reviewed Demo iframe embed configuration
- Responsive iframe ready: desktop `UfpbECISjN`, narrow `7WL7ofkn1K`.
- Fixed width below minimum: desktop `bzvYAcX_At`, narrow `iUZK3CzeZ5`.
- Owner-facing framing blocked: desktop `jqBlA8pdFS`, narrow `oltBmjnWAu`.

These bind Embed to the selected Link and immutable seven-Screen Demo Publication, with responsive/fixed choices, a viewer preview, width/height, descriptive iframe title, escaped code, Copy, and test actions. All six now use the public `fact-book/product-tour/share/onboarding-walkthrough` route rather than an opaque `/open/` token. The ready pair explains that owner previews do not count in analytics. Invalid width shows inline and summary errors and disables Copy. Blocked framing distinguishes host policy from Link revocation and provides owner guidance; visitor-safe embed failure remains the existing generic unavailable design. All six frames were re-rendered and screenshot reviewed after the route correction. Third-party framing still requires runtime verification.
## Reviewed Demo Link analytics
- Populated per-Link overview: desktop `AL8WPifNow`, narrow `K65u54UQ8T`. These now show views, Screen progress, and completion only. The older narrow foreground Screen time and CTA drill-down `WKWSZgdnGS` is a future concept.
- No views: desktop `SP4x5f3BuL`, narrow `BLrP6caTx3`.
- Loading: desktop `4kucBEeMsA`, narrow `-AzrME3T_E`.
- Partial ingestion: desktop `BD_1_T9ZiG`, narrow `uq7-mOBAN-`. Views are confirmed while Screen progress and completion remain unavailable during processing.
- Request failure: desktop `KsjCK69p9Y`, narrow `QwsRwo9EFh`.
- Historical tracking-disabled proposal, **not an implementation target**: desktop `D4JcV4jRQg`, narrow `WsIPx5d4bv`.

The current states distinguish measured zero from temporary unavailable/not-yet-processed results, show explicit Link and Demo Publication context plus date range/timezone, and make ingest delay and request failure visible. The tracking-disabled pair is retained only as historical evidence because qualifying public views are tracked without a per-Link switch. Populated figures and screenshots are synthetic design fixtures. Doop frames do not prove collection, session logic, analytics privacy, or chart interaction.
## Reviewed analytics filters and Project rollup
- Demo Link filters open: desktop `aG-5VctcEu`, narrow `jZe2HUuerR`. The date selection stays scoped to one named Link and shows the time zone; it does not silently combine another Link.
- Project analytics populated rollup: desktop `FlLKknE2f1`, narrow `9FfnvFyEZ-`. Synthetic results from two tracked Links are summed explicitly: 540 successful view loads and 258 completions. Rows lead to separate Link analytics. Both frames were screenshot reviewed after the initial-metrics update.
## Reviewed Project analytics states
- No tracked Links: desktop `KJnNZOxDhQ`, narrow `TkbCWLMSN0`.
- Loading: desktop `Y_sRpsWztF`, narrow `-qWLHgwWca`.
- Request failure: desktop `QHqEW2orQ0`, narrow `EOEckkXFfg`.
- Access denied: desktop `EMeUN6Dom2`, narrow `anIRQ8zbkS` (replaces the earlier narrow access-denied visual for new work).

Empty offers the publish/Share path with a separate theme-swappable SVG. Loading uses unresolved shapes, not zeroes. Failure withholds unconfirmed totals and provides retry. Denied withholds Project/Link/Publication and metric details, with generic Projects and Organization recovery. All eight frames were screenshot reviewed, including a correction to the permission-state spacing/navigation.
## Reviewed Extension popup refresh
- Ready destination and capture choice in Ossie Pop: popup 380×600 `2j4VeLxMZZ`, narrow popup 320×568 `65foU4nPyX`.

These show the original octopus, selected connected instance (with switch affordance), Organization, Project, Document/Demo choice, supported tab, one recent Project item, and portal route. The selected Project is the Media Library destination. Both were screenshot reviewed after compressing spacing to make the recent item visible. The earlier Inter popup frames remain historical functional references. No real extension capture behavior is established by these frames.
## Reviewed Extension popup connection states
- Instance switcher open: 380×600 `jpXfGh29O-`, 320×568 `RJSFqW9wJp`.
- Signed out: 380×600 `sXkGmKUgeC`, 320×568 `6XFN2qqeFV`.

The switcher keeps the current capture context underneath and offers two independently connected saved instances plus an add path. Signed out offers sign-in or self-hosted instance addition and uses conditional local capture-retention copy. No contact, email, or external send is implied. All four frames were screenshot reviewed.
## Reviewed extension popup instance selection and entry
- Ready: 380×600 `2j4VeLxMZZ`, 320×568 `65foU4nPyX`.
- Saved-instance switcher: 380×600 `jpXfGh29O-`, 320×568 `RJSFqW9wJp`.
- Signed out: 380×600 `sXkGmKUgeC`, 320×568 `6XFN2qqeFV`.

All use Ossie Pop with the original octopus and Bricolage Grotesque/DM Sans. Ready `2j4VeLxMZZ` / `65foU4nPyX` (380×600 / 320×568) now identify one connected instance; the narrow ready frame summarizes recent work rather than clipping a card. Change-instance `jpXfGh29O-` / `RJSFqW9wJp` shows sign-out before connecting another origin. These four frames were reopened and screenshot reviewed after correction. The older two-connected-instances frame is historical only. Signed-out text avoids claiming that a local capture exists. Screens are static visual references, not proof of extension APIs or connection flow.
## Reviewed extension capture and save popup journey
- Recording: 380×600 `5QDxQpqgaP`, 320×568 `xr6FktuDoY`.
- Paused: 380×600 `XJ4OkStri3`, 320×568 `QhRUo-_6Gc`.
- Step review: 380×600 `ZTLKWEFSp5`, 320×568 `5VlQMJKoPx`; synthetic captured screen highlight was corrected to cover the selected control.
- Save pending: 380×600 `EpOas-n-KO`, 320×568 `dIBKazXyV_`.
- Save interrupted/unknown Draft outcome: 380×600 `JjBsgeaCEy`, 320×568 `dHT4ppQWVS`.
- Confirmed saved: 380×600 `CLfPhJSW7F`, 320×568 `-u6Kms8Ib6`.

The instance/Organization/Project destination remains fixed while recording and paused. Recording `5QDxQpqgaP` / `xr6FktuDoY` and Paused `XJ4OkStri3` / `QhRUo-_6Gc` show three server-confirmed Steps and a dedicated Pause/Resume button plus discoverable shortcut; the 320px compositions summarize the latest Step so both actions fit. Those four frames were reopened and screenshot reviewed. Pending and interrupted states must show which individual actions are confirmed and which remain locally recoverable; a finishing/review action is not the first bulk upload. The existing review and save-result frames require a further pass before being called current implementation references.
## Reviewed extension popup recovery
- Restricted tab/host access: 380×600 `Nh9MXIfrw6`, 320×568 `oGmShN7seE`; no steps are claimed, fixed destination remains, retry/choose-tab paths are visible.
- No eligible Project: 380×600 `076hHnnUHt`, 320×568 `I2io-ScZVQ`; connected instance and Organization remain visible, separate theme-swappable folder SVG, Project creation/switch paths, and disabled Start capture.

All four frames were screenshot reviewed; the first 380 Project screenshot used a transient font fallback and was rechecked after the web font loaded.
## Reviewed extension instance connection flow
- Pristine: 380×600 `O4tHT-uxK8`, 320×568 `xrmjvqTlEa`.
- Invalid remote HTTP: 380×600 `xbAkVd5YF5`, 320×568 `c8mtuJnfEF`.
- Verifying exact origin: 380×600 `tpauD7HdBJ`, 320×568 `KPp2vJLrKh`.
- Compatible, sign-in still required: 380×600 `zP9uwiktv7`, 320×568 `gqLAC-LcEI`.
- Incompatible: 380×600 `gjMqcwlw3N`, 320×568 `kieLCBJz2b`.
- Unreachable: 380×600 `hRbL6EPBdM`, 320×568 `Xj1WBl5bgB`.

All twelve frames were updated and renamed to **Connect instance** from a signed-out, no-connected-instance state. URL validation distinguishes remote HTTPS from localhost development; verification does not sign the user in. A compatible result invites sign-in to the verified origin. Incompatible and unreachable results retain the entered origin and offer distinct recovery. All twelve frames were reopened and screenshot reviewed after revision; the 320px layouts were tightened so Verify/Sign in and Back remain visible above the footer. The discovery endpoint and one-time-code authentication handoff are specified in `extension-spec.md` and the accepted decisions.
## Reviewed operator and Document export refinements
- Instance status healthy desktop `ru7X9awvkk`, degraded desktop `7tj8d_i3c7`, degraded narrow `UBe2JJTSAx`: decorative eyebrow text removed and each screenshot rechecked. Healthy narrow `eOaes2AOpL` shows six safe checks, backup caveat, and no secret values.
- Document Share → Export narrow sheet `u3RqlEl_ex`: PDF/HTML/Markdown options, published source, page size/orientation, cover/Contents, source links, captions, theme colors, and filename preview. Screenshot reviewed after increasing control legibility.
- PDF rendering narrow `XwLsG9PVLY`; failed narrow `b3cO-YvQTA`. Both match the existing reviewed desktop job states; the narrow failure footer was fixed so both recovery buttons fit.
- PDF ready desktop `MN1jPFRutK`, narrow `JcrevrhwnP`: 8 pages, 5 screenshots, 2.4 MB synthetic file receipt, explicit Download and Done, no claim of an automatic download. Both were screenshot reviewed after fixing the footer styles.

The operator frames are historical proposals because operator UI is deferred. The export frames are visual contracts only; they do not prove rendering, download, media packaging, or authorization at runtime.
## Reviewed entry refinements
- Sign-up current desktop `AeT0Fx_4sD` and narrow `f9v_7vs3gm`, create Organization `L6lLDMj5FU` / `Wk5w01SXE8`, invitation accept `-Pc6Kt3BXu` / `tx0DXQ1IDb`, unavailable invitation `UyZzNYrmq1` / `BurJZQj3Ip`, and sign-in `6eRCguH7oV` / `t2YSZFSfjz` had decorative eyebrow text removed and screenshots rechecked. Narrow sign-in credentials error `J3w3T3xpJP` was also rechecked.
- Sign-up duplicate email: desktop `igoofRMB-m`, narrow `lSIvmcR9yd`; inline email error, preserved values, and sign-in route.
- Sign-up pending: desktop `XfSUfDbV2t`, narrow `1YHQo5_08s`; values remain visible and repeat submit is disabled.
- Offline before sign-up submission: desktop `QBSs4cnoFL`, narrow `a-Uda8b0iO`; entries remain and reconnect action is explicit.
- Definite account-creation rejection: desktop `-XIJClxn39`, narrow `P5RaRDaiYA`; values remain for retry. Lost response after submission: desktop `KDKrVldajp`, narrow `GdO8X1Y7gM`; values remain but repeat Create is withheld until a read-only account-status check. The two new 1280×800 / 390×844 frames were screenshot reviewed for fit and truthful recovery copy.

All new entry states were screenshot reviewed for clipping, hierarchy, labels, and narrow composition. Static frames do not prove validation, focus, or network behavior.
- Sign-up invalid email and mismatched confirmation: desktop `Xi-mcPkxY2`, narrow `e8IPZfuZTY`; compact summary plus per-field errors, preserved values, and visible submit. Screenshot reviewed. Runtime must move focus to the first invalid field.
## Reviewed operator configuration proposal
- Missing public origin and session keys: desktop `d781p1-pbF`, narrow `dPbh0ZzdDA`; both distinguish required missing values from healthy database/media and keep secrets, DB URL, and private paths out of the UI. Screenshot reviewed. These are historical operator UI proposals, not initial build screens or a promise that startup can continue with missing keys.
- Storage full: desktop `U3R6ZgZePr`, narrow `s1Z8esi_3n`; healthy DB/origin remain distinguishable, capture/upload/export are blocked, referenced media is protected, and recovery requires operator action. Screenshot reviewed. No automatic deletion is implied.
## Reviewed Media Asset deletion entry
- Unused Asset named Old export cover, with zero Draft/Revision/Publication references: desktop `1udlFxzUYy`, narrow `10whG944-t`. Confirmation names the Project and removed originals/derivatives; server rechecks references and blocks deletion if usage changes. Both screenshots reviewed. Existing used-asset detail frames `GBsFEu3Nd9` and `KBWDIkeRyp` show Delete unavailable. The pending, rejected, confirmed, and unknown outcomes are indexed immediately below.
- Media delete pending `1dUG3ZaOdq` / `kk0ifjLVOc`: repeat/cancel actions withheld while reference recheck runs. Newly referenced rejection `Y1gdiaGgiu` / `wEpDChi_-N`: asset retained and View usage offered. Confirmed removal `7PH_pWcdEu` / `0y0-htHvxr`: library receipt and counts updated; referenced originals remain protected. Unknown outcome `TrPSNtmPIh` / `6AmZhQOtGf` withholds repeat Delete and checks asset status first. All five pairs were screenshot reviewed.
- Media deletion lost response: desktop `TrPSNtmPIh`, narrow `6AmZhQOtGf`; result remains unconfirmed, repeated Delete is withheld, and a read-only asset-status check is primary. Both screenshots reviewed.
## Reviewed extension destination pickers
- Project picker: 380×600 `D3ogwm85S1`, 320×568 `NYHHxdX81s`; only eligible Projects on the selected Organization are shown with fixed capture destination.
- Organization picker: 380×600 `hcbJycxdUs`, 320×568 `CGOR6INisG`; switching Organization requires a new Project choice, and existing captures never move. Each screenshot reviewed; narrow font loading was rechecked.

---

<!-- Canvas guideline: ossie-screen-map-3 -->

# Ossie screen map — continuation 3

See `ossie-design-reference`, `ossie-screen-map`, and `ossie-screen-map-2` for prior references. Static frames are visual contracts only.

## Extension instance states
- No instance saved: 380×600 `RHnTObqcAk`, 320×568 `FkzEX53FlO`; Add instance is the only primary action.
- Selected Ossie local but signed out: 380×600 `sXkGmKUgeC`, 320×568 `6XFN2qqeFV`; corrected in place to name the selected instance and sign-in target. No-instance and signed-out states now differ.

All four screenshots were reviewed after edits. The no-instance illustration is separate from the octopus brand asset and uses theme tokens.
## Extension destructive connection flow
- Historical two-instance removal proposal: 380×600 `jTTx3H_Pi5`, 320×568 `6X349jHeDJ`. Both frame titles now identify them as historical. Their parallel connected instances and bulk unsaved-step wording contradict the accepted one-instance, immediate-server-capture model; do not implement from these frames. Current sign-out/change-instance references are `jpXfGh29O-` / `RJSFqW9wJp`.
- One-instance verified sign-in `-FispL3quP` / `RPOy9d6drF` (380×600 / 320×568) now has no second connected instance, offers sign-in to the verified origin or another URL before connection, and removes decorative overline text. Both screenshot reviewed; 320px footer spacing corrected.
- Capture privacy warning before Start `rAD21Rx9Dx` / `_d3fZPON6Z` (380×600 / 320×568) names the connected instance, Organization, and Project; says accepted actions upload immediately; warns that later redaction does not erase the original; and points to Pause and Alt+A before sensitive pages. Both dialogs were screenshot reviewed for fit and reachable controls.
## Reviewed Project creation
- Base create Project `8oi9dqo9PL` / `SxDitG_nvu` had decorative eyebrow text removed and was screenshot rechecked.
- Required name invalid `9MEAHOZVTw` / `RDRz3h1Bq4`; pending `4dJmWk4eQb` / `uoZWK-87yY`; definite rejection with preserved entries `a8gv9Sny4G` / `cF9fpHKR9y`; unknown result with status check before retry `CsmOyOofuP` / `A9L4aqg0Ot`. All desktop/narrow screenshots reviewed. The accepted server rule is a required name of at most 120 characters, unique within the Organization ignoring case; these visual states do not prove server validation.
## Reviewed Projects collection recovery
- Loading `wUtSADAXZ5` / `iiI2d-WdAi` shows no invented counts or active search results.
- Read failure `SOmfIul7aE` / `fG4qMIjg5b` keeps Organization context and provides a clear retry; button styling was corrected after screenshot review.
- Access denied `O_0lVEC4es` / `QXYelcBPkU` hides Organization and Project specifics and routes to the user's Organizations. All desktop/narrow screenshots reviewed; web-font fallback was rechecked.
## Reviewed Organization invitation creation
- Pending `xS2yNjSN4L` / `XYBoFIf8OH` keeps the selected Member role and seven-day expiry visible while link creation is in progress; repeat creation is disabled.
- Definite server rejection `g1Dkwi-MJz` / `1gE3vRS30U` preserves selections and offers retry. All four desktop/narrow screenshots reviewed. The single-use, seven-day invitation rule is accepted in [accepted decisions](accepted-decisions-2026-09-30.md).
## Reviewed invitation revocation
- Confirmation `axr4ETw5J8` / `LAgtwLoIVU` had decorative eyebrow text removed and was screenshot rechecked. Pending `vvGBxWxgjt` / `oiWnzFJIMz` disables repeat submission. Unknown result `EG2dJH-Dht` / `sFewtDCDFO` directs the Admin to verify latest status and keep the copied URL private. Confirmed revoked result `vfo6nC6m_0` / `JK7s9UGIRH` updates the list and notes existing members remain. All desktop/narrow screenshots reviewed.
## Reviewed Organization appearance: internal app and publication
- Internal preview `o5PGR5Og1M` / `J8A-WhvGSC` (1280×920 / 390×844) stages Midnight Signal and Sora/Manrope for Portal, Editor, and Extension. Saving `QDKYzWjQjz` / `0liuYlVTGw` (1280×800 / 390×844) holds the current internal Ossie Pop while in flight. Saved `1CKqNcKb6V` / `7mn_DsW2UK` (1280×800 / 390×844) changes the internal app only. Failure `ykZf_ANgY2` / `Dhi6Bkl1if` (1280×920 / 390×844) preserves the staged choice for retry. Each pair was screenshot reviewed.
- Separate publication preview `mRCzcpH6Oy` / `khWgZh2S2g` (1280×920 / 390×844) shows six public presets, a published-guide Reader/Embed preview, and the effect on all active public Links without changing the internal app. Saving `pJld866UYy` / `gEMgrAZRro` holds public Ossie Pop; saved `zAbodf6Fvm` / `pn97J_RGWt` shows Midnight Signal on active public Links; failure `sO_TLlGq12` / `3K4NqdaeaQ` preserves the preview and offers Retry. All eight frames were screenshot reviewed for fit, hierarchy, and state copy.
## Reviewed Organization settings in current Ossie Pop system
- Admin base `537Lf8h6UT` / `uXQ3vPSMgU` shows the Organization name, role meanings, and current admins.
- Required name invalid `VEMIFyklA8` / `LeM9nT5JnL`; save pending `FDW37aw-eD` / `KcgXpBeiGH`; definite rejection preserving the proposed name `YXSYhKl2Z8` / `-O0p9wFvKO`; successful rename with updated workspace context `wQknv0C-Py` / `HyagnqNNCs`; Member read-only `ZpVkm0EWRy` / `CsYJ-r7Ldq`. All desktop/narrow screenshots reviewed and mobile clipping corrected. Historical Northstar Organization settings frames are superseded by this Ossie Pop set.
## Reviewed self-host backup readiness proposal
- `UZTBToVfdc` / `3mEfV16tLg` show the backup set (PostgreSQL, referenced local media, private configuration), restore rehearsal, and an explicit unknown restore-test status. Screenshots reviewed and desktop alert/nav corrected. These are design proposals; operator identity/access and backup integration remain open. No secrets, raw paths, or tenant data shown.
## Reviewed shared shell refresh
- Organization switcher `-WZCUl0DGZ` / `hq9hDAsfif` replaces historical Northstar references with the current Ossie Pop shell and shows role/count per Organization.
- Narrow navigation drawer `bOvFdadR4N`; account menu `lm52t505Sz` / `G5s8excmi3`; generic workspace loading `OpyszsZlXB` / `s9bcksTWII`; global access removal `UxN1OAMSzM` / `sue2oB85oe`. These conceal Project content until access is known. All screenshots reviewed.
- Instance controls denied `jAZs2Doq_H` / `Vqnnx6gORg` hides diagnostics and secret configuration while routing back to available workspace work. These are operator-access proposals pending the access-model decision; both screenshots reviewed.
- Existing Extension side-panel references `I-KuuFyrYl`, `ZaEn8Xq2pV`, `TwL6wYsiqf`, `iTaOtVYBCk`, and `JhCL-aWKF8` had decorative eyebrow text removed. Their state headings, progress, and action labels now carry context; all five screenshots rechecked.
## Reviewed Document Link analytics completion
- Existing populated `X8IV39wL_c` / `j_0YcMifqM`, no views desktop `7eXzNQKsev`, loading desktop `-xw_FNSwNc`, partial ingestion desktop `aMHhacWZIY`, and request failed narrow `qWSIl7JYol` had decorative eyebrow text removed and were screenshot rechecked. Tracking-off desktop `xQwJbDEUEl` is historical and outside the accepted initial product.
- Added no views narrow `H0IJBcRwg9`, loading narrow `0hsSXpDTEG`, partial ingestion narrow `KKZCHYph4D`, and request failed desktop `fNZnB1GMzs`. Tracking-off narrow `7zZCnZddgp` is historical. All screenshots were reviewed for their visual states; implementation must distinguish measured zero, processing, and failure without offering a tracking switch.

## Reviewed Project deletion confirmation and pending
- Owner-editing settings `CyNi3T4R31` / `3x8VkYawNC` expose the accepted Delete Project action; Archive stays deferred. Confirmation `k5uyLDZhuv` / `VoL_aieFvk` (1280×800 / 390×844) lists affected counts in the proposed UI, requires the Project name, and explains immediate access/Link blocking, 30-day restore, purge, and Link reactivation after restore. Pending `d6DPncZEQz` / `2LvG93vv0y` prevents repeat submission. Definite rejection `iSv0dAnqDH` / `4rrfsO0frb` preserves the named confirmation and refreshes authority before resubmission. Unknown outcome `f6w9uxR462` / `hZ5xmCgYuG` requires an authoritative status check before any retry. The deleted/recoverable result `E6Ol4lTSeH` / `QM4mcDHJGy`, Restore confirmation `AyR0GoV8yu` / `CMJkRCB_Em`, Restore pending `pJvzvruB-X` / `wbAmJtkGVw`, Restore rejection `IxPDFn9iMa` / `Bn4LQx-vit`, Restore unknown outcome `VwZt8OIKjQ` / `xcH6P-K2-j`, and restored result `Eu7znJsGPj` / `7YmTMptr9g` pause Links while deleted and resume previously active, unexpired Links after confirmed restoration. These twenty-two 1280×800 / 390×844 frames were screenshot reviewed; static counts and dates are illustrative and must come from the server in the application.
## Reviewed Project Member add/removal
- Add existing Organization member: desktop `C-rWSGHYaN`, narrow `dBlAz3HEfJ`; pending `RjnJZI8YLz` / `r8lyUWOsoR`; stale-candidate rejection `Whm2dPCoMg` / `wXXNGWumrY`; confirmed Priya added `lbzu_UP60W` / `U63HFBXXZI`.
- Remove Leo: confirmation `MPd0jg5cMn` / `I3_NUwBsdz`; pending `AeU-1r7Vvz` / `pqZs_-vvl6`; stale-authority rejection `FrTwRnaAHF` / `MpbcId9ab9`; confirmed removed `nuQ-uhwQ2a` / `4k_4yzbbK5`. Existing content and published links remain. All new/edited frames screenshot reviewed; narrow confirmation eyebrow removed.
- Organization appearance narrow theme preview `J8A-WhvGSC` had its decorative overline removed; heading and Settings navigation remain. Screenshot rechecked.

## Reviewed UI Atlas cleanup and narrow controls
- Desktop form/validation `e3GY5vueEQ`, advanced selection `tyVs5A8fgw`, upload/dialog/loading `a6GKor2wn8`, and six-theme comparison `vDZBVt6gLB` had decorative overline labels removed; advanced-selection headings gained a sans fallback when the web font is unavailable. Narrow invalid/select `MUEFjDlK-F` lost its decorative overline and frame metadata. All five screenshots rechecked.
- New 390×844 controls: combobox, selected chips, radio, checkbox, and switch `PqLU6UK1WF`; upload progress/error, expiry, loading, destructive dialog, and toast `Dc6xm_pXb_`. Both screenshot reviewed after 44px target and progress-bar fixes. Static frames define appearance; keyboard and upload behavior require implementation proof.

## Reviewed extension host-permission recovery
- Missing site access uses `Pd8lxuc768` (380×600) and `nfwrg2qAUh` (320×568): selected instance/Project retained, no captured steps claimed, Review site access then retry or choose another tab. This is distinct from protected/restricted-tab references `Nh9MXIfrw6` / `oGmShN7seE`, where granting host access may not help. Both new screenshots reviewed for fit and 44px recovery actions.
- Permission request pending `bbWHIio5AY` (380×600) / `pjW9QINGKc` (320×568) keeps the destination visible, disables repeat request, and claims no captured steps while waiting for the browser prompt. Both screenshots reviewed; 380 typography fallback corrected. Protected-tab pair `Nh9MXIfrw6` / `oGmShN7seE` now prioritizes Choose tab, avoids suggesting host access can unlock browser-protected pages, uses 44px actions, and has screenshot-reviewed sans fallbacks.

## Reviewed motion details
- Extension recording `5QDxQpqgaP` / `xr6FktuDoY` has a subtle active-status pulse, 44px controls, and a `prefers-reduced-motion` no-animation fallback; both widths rechecked for fit and font fallback. Demo selected-hotspot editor `w-6mmqzx3Q` reveals its instruction bubble once over 180ms, with reduced-motion fallback; screenshot rechecked. These animations communicate state/selection and do not imply implemented capture or editor behavior.

## Reviewed empty Demo editor pairing
- Blank Demo Draft `J2uVMzYGvy` (1280×800) no longer shows the decorative “New Demo · No screens yet” overline. Its action targets are 44px and font fallbacks stay sans when web fonts are unavailable. New narrow pairing `6yfE-vtokJ` (390×844) keeps Project Media Library, upload, and extension capture paths visible; Preview and Publish remain unavailable until a Screen exists. The theme-swappable stage SVG is distinct from the original Ossie octopus. Both renders were screenshot reviewed for fit, hierarchy, spacing, contrast, alignment, and realistic content.

## Reviewed Demo first-Screen upload failure
- `ZF0Bwko7d5` (1280×800) / `xLkAgZduyt` (390×844) show a failed initial screenshot upload without a phantom Screen or Media Asset. The file remains selected in this illustrated browser state, Retry upload is primary, and users can choose another file or Project Media Asset. Preview/Publish stay unavailable. The failure illustration uses a theme-swappable SVG and the original octopus remains in the brand header. Both widths were screenshot reviewed after swapping the misleading play glyph for a failure mark.

## Reviewed extension side-panel recent-list states
- Ready/populated `xmoVHi0_WK` (420×800) and new `mLUu-LM9k5` (320×844) keep instance, Organization, Project, supported tab, and capture action visible. The 420 reference was rechecked after sans font fallback and 44px primary action fixes.
- True empty `gNMU85RGhl` (420) / `hAuqaTxmED` (320) shows no recent items without disabling capture; the card uses a separate token-driven SVG, while the original octopus remains in the brand header. Loading `EGNJVIgQw-` (420) / `dVSxlsrZht` (320) uses skeleton rows and a reduced-motion fallback without claiming zero results. Request failed `792jC9FvYu` (420) / `7v1yOHxQbI` (320) keeps capture available, distinguishes failed read from empty, and offers a 44px Retry recent items action. All new frames were screenshot reviewed at their target widths for fit, spacing, hierarchy, contrast, alignment, and realistic copy.

## Reviewed narrow extension side-panel capture journey
- Recording `P6mtIWHZrP`, step review `ZnfBexRmB-`, save interrupted `9-8xppCCEf`, and confirmed save `4zud99-_wu` are 320×844 pairings for existing 420px states `ZaEn8Xq2pV`, `TwL6wYsiqf`, `iTaOtVYBCk`, and `JhCL-aWKF8`. Each retains the fixed instance/Project destination, local-versus-confirmed status, and primary recovery or next action. The narrow review strip has an explicit horizontal-scroll cue; both widths have 44px footer actions. All eight state renders were screenshot reviewed for fit and claim accuracy.

## Reviewed Document empty-editor overline cleanup
- Empty Working Draft `5uM2q_lH5L` (1280×800) no longer repeats “Document setup” above the functional “Before you publish” inspector heading; screenshot rechecked. The narrow counterpart `bm8FgbAFrB` did not contain that overline.

## Reviewed Shared Link rename and duplicate
- Rename uses the existing Link address, Publication, access, and view history. Desktop / narrow pairs: open `h_9hkzhDwh` / `2fqJVvIUAk`; required name invalid `4RNCl_ApvD` / `pCBoDIFnnq`; saving `7WK-CbL91K` / `_Ye8357p16`; definite failure `Ydq0kcoF8y` / `5BuXlbVJ1z`; outcome unknown with status check before another submission `UZY9Ynq8ga` / `HerrTX19LJ`; saved `SLjvKuqi2P` / `gDVRRCGU7o`.
- Duplicate creates a separate public Link and analytics history. Review `alCOF6kkmc` / `ban65U7Qbp`; missing Publication `7S7Khk8OsO` / `MIde0cP23I`; Project-unique slug already used `tYr5eIItda` / `6Ci_Y3Rm02`; creating `_98fVB_Ilf` / `PxriJIp5dk`; definite failure `GgljPC5CLV` / `Dn41X2WH8D`; unknown result `_dcYuLKRhW` / `ASIV1cNeBB`; created `Qiz2qw8nyJ` / `WbSLrubRJT`. All fourteen 1280×800 / 390×844 frames were rendered and screenshot reviewed. The form shows an editable `partner-copy` slug and its full public route under the selected Organization and Project; used slugs are never reassigned, even after revocation. Each Link is public with optional expiry and has separate views. Created-state URL copy and footer fit were corrected. No token-secret or tracking-toggle control appears.
- The earlier 24 screenshots established layout fit, not current Link semantics. Source Link ownership and authorization must be checked against the settled specification before implementation.

## Final audit cleanup of existing frames
- Internal policy and designer annotations were replaced with user-facing copy in many Share, invitation, analytics, appearance, and operator examples. The 2026-10-01 decision record overrides older Open wording; former Owner becomes a Project Member after transfer, and operator UI proposals are deferred. Any frame still contradicting those rules is historical until corrected.
- The 320px extension popup and side-panel references received a readable compact type floor and scrollable content where needed. The ready state, destination pickers, step review, save interruption, destructive dialog, recent-list failure, and no-Project state were rechecked. `ZnfBexRmB-` now keeps both review actions fully visible; `9YdXVzJb7G` keeps its disabled capture action and explanation inside the 320×568 frame.

## Reviewed live Document editing and true Redaction
- Annotation tool strips `12lT_WbCNq` / `xiLk9j3Eh0` (1280×800 / 390×844) distinguish visual Blur from True Redaction. Confirm `9EaSdrcNaZ` / `kmkfKgQujj` explains derivative creation and unchanged references. Saved derivative `_TmYRf4etz` / `4XKrrkmXVL` shows opaque removed pixels on this Step's new image and preserved original/Publication references. Definite failure `OzKYslh8QH` / `D8s8ik4QEb` keeps the original Step image and selected region for retry. Media Library derivative detail `GKp2PkHUbe` / `7FJdaSbtc3` shows the new protected asset, its original source, and one Draft usage. All ten frames were screenshot reviewed.
- Live Document editing `XWrd0eJBqx` / `AXakZPZbik` and Demo editing `Pdw8Vkcrth` / `T0YM1wpm7y` (each 1280×800 / 390×844) name another editor's presence and show this actor's Undo/Redo with 18 of 100 grouped browser-memory actions. Demo connection-loss `VxKHhgcynD` / `uUuVcDK2MF` keeps the proposed edit visible, blocks Preview/Publish, and requires a current-Draft check before retrying. All six new frames were screenshot reviewed. These are static interaction targets, not runtime proof of synchronization.

## Reviewed file-type, size-limit, and screenshot-replacement consequences
- Current Media upload `5s9oIIHRS2` / `aNghAFxKX3` (1280×800 / 390×844) offers only PNG, JPEG, WebP, and GIF, with this instance’s 25 MB per-file default. A new too-large state `-UCai9rwtK` / `Tbx35mL0nU` rejects a 32 MB WebP, explains how to choose a smaller file, and preserves the other files’ statuses. All four were screenshot reviewed.
- The Audio filter was removed from the current populated, filtered-empty, first-page, second-page, and used-asset Media Library frames: `Vvi9axpJ_n`, `ym0ZAUOSYW`, `7W6tciBU2U`, `4MQGvBzEFU`, `8Q-MkYMGRh`, `Aer-dXKHI9`, `-G8mlW8JVS`, `nvgWbDXB0_`, and `GBsFEu3Nd9`. Each revised frame was re-rendered and reviewed. Audio remains outside the initial product scope.
- Screenshot replacement confirmation `PddWINR0n9` / `krlgxS2q_N` (1280×800 / 390×844) names the selected new Project Media Asset and the two annotations this Step will lose. It preserves the original capture, its other uses, and existing Publications. Both dialog layouts were screenshot reviewed; source-relative crop geometry still requires implementation verification.
- Crop preview `eqUSD-UdO0` / `hgZsU7X38d` (1280×800 / 390×844) compares source screenshot with the cropped Step view, visibly retaining the References highlight while explaining that source pixels and mark geometry stay intact. Both layouts were screenshot reviewed after fixing the preview mark rendering. Cropping math and keyboard manipulation remain runtime verification tasks.

## Reviewed Document Embed at both widths
- Desktop `RHVYlXoe4Z` (1280×800) and narrow `woWrV2UawR` (390×844) show the same published-copy Link, Project-unique slug route inside iframe code, current publication theme, link-specific analytics, expiry and revocation. The mobile sheet keeps its preview, dimensions, frame title, wrapped code, and Copy action within the viewport. Both were screenshot reviewed after the desktop route/copy correction and narrow frame creation. Real iframe framing, focus, and analytics need browser verification.


## Reviewed Demo screenshot-only Library insertion — slice 051

- Selected Screen: desktop `VbizG6RUPL`, narrow `PpAlbuLqJR`. Named Chapter and Screen position, uncropped screenshot and editable title/alt are visible; the new Screen has no Overlays.
- Project Library review: desktop `EsXSYtU-2F`, narrow `RlSRp-2VgN`. Project-scoped image selection leads to required title/alt review and an exact named Chapter gap after Welcome/before Choose template.
- Exact insertion outcome unknown: desktop `JJAZPur88u`, narrow `0dtDyhJhzR`. Frozen image, labels and gap remain visible; editing, dismissal and repeat insertion stay locked while Check Screen outcome resolves the exact attempt.
- Stale position: desktop `OIsiaTJzOk`, narrow `gzfqH5JZAt`. Reviewed and current peer-changed order remain separate, with explicit Review current position/Cancel and Add disabled until fresh review.

Root personally inspected all eight final 1280×800 and 390×844 screenshots for fit, spacing, hierarchy, contrast, alignment, realism and original-octopus branding. Existing frames remain unchanged. [Slice051](../plans/051-demo-screen-library-insertion.md) records completed browser acceptance and its limits; static references alone do not prove authorization, focus, source verification, synchronized history or picker virtualization. The scope is screenshot-only insertion from existing Project Media Assets, leaving those assets and existing Publications unchanged. Inline upload/capture, Screen moves/deletion, new overlay tools, Draft Preview and Publish remain outside this slice.


## Reviewed empty Demo Chapter creation — slice 052

Review `keFykxZoMI`/`3SjgFrNmwe`; invalid title `2_-kRmk7cK`/`lODTol1SGm`; confirmed empty Chapter `YTmqVEmPQ_`/`rzuA3Jodlr`; unknown outcome `dgROfogrjg`/`cvwql6UVRa`; stale reviewed gap `OdqeLdiuGt`/`PII5iCiNm6`. Root personally inspected all ten final desktop/narrow screenshots. Named original/current gaps and retained title require explicit review, and the new Chapter has no Screens. See design-reference and plan052 for runtime evidence and limits. Existing frames remain unchanged.


## Reviewed retained Demo Screen moves — slice 053

Current-scope review `6OdR4HGVO-`/`DuR9H0VY-k`; exact unknown `6gG-i3eSU4`/`Wm7djYo40B`; stale explicit review `-XXQnVdS_6`/`ka1wfH34p9`; persistent inline navigation repair `Q7uVjz-7gy`/`VOsOSgKUak`. Root personally inspected all eight final screenshots. Existing Screen move chooser/confirmed/pending/rejected references were also inspected for lifecycle semantics; their future Preview/Publish/Overlay controls do not authorize incidental implementation. See design-reference and plan053 for runtime status and limits.


## Reviewed retained Demo Chapter moves — slice 054

Populated chooser `B4wqihhL6u`/`z1VtI9FyKB`; empty-first missing-start review `e_YaqaRdzB`/`m0KoTMsTyB`; strict unknown `jHe4Y4ObW6`/`IOP2czfxhE`; peer-stale explicit review `ivf1vXcK7y`/`jRvFiAgMca`. Root personally inspected all eight final screenshots and existing Chapter lifecycle references. Attached Screens/Guides and current selection are retained. See design-reference and plan054 for separate runtime status; frames do not enable future publishing or overlay tools.


## Reviewed ordinary Demo Screen deletion — slice055

Current-scope desktop/narrow pairs: confirmation `3-6zftTDmG`/`QeSLqI30_2`; last-Screen empty Chapter `Y-WaZqgvZh`/`qlrtsdFOPK`; strict unknown `brKEdF6HZn`/`G9dQfEPxwb`; peer stale `0sotFl_QsR`/`gQ4mbs0lBd`. Root inspected all eight actual renders and the corrected stale pair, whose Guide point remains20% across/62% down while supported labels change. Fit, spacing, hierarchy, contrast, alignment, realistic labels and original octopus branding pass. Runtime uses shared scrolling narrow sheet/full retained review rather than static inset composition. [Plan055](../plans/055-demo-screen-deletion.md) separates verified runtime and remaining coverage; future CTA/routes/Preview/Publish controls remain excluded.


## Reviewed ordinary Demo Chapter deletion — slice056

Populated retained unit `KvezNZruHj`/`Q8e35xueiz`; empty confirmation `U5FlBibKyX`/`UM0KdoDTSj`; strict unknown `C1I3Vnjj81`/`qDkBUUjLCH`; peer stale `7PyVRNCTT8`/`MnZ0XNrz_Y`; last-Chapter blocked `Ik3o5H86SZ`/`FjZ4mXJfnW`. Root personally inspected all ten actual desktop/narrow renders before implementation. Review names the complete ordered Screen/Guide unit, preserves originals and keeps at least one active Chapter. Runtime uses the existing shared scrolling narrow sheet; [plan056](../plans/056-demo-chapter-deletion.md) separates verified runtime/proof evidence and coverage limits from these static references. Future Overlay/routes/Preview/Publish controls remain excluded.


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
# Document publication theme-reference correction — slice071

Root inspected actual blocker/ready/pending/confirmed/failure/unknown/authority-loss/fix-return desktop/narrow publication frames under CodexPublication. Ready JXqvusuX21/bSc6w4rf0p now says Links use the Organization's current publication theme, replacing stale recorded-appearance copy. Confirmed ha4N0EkTP8/HHo0Q-Z9FL no longer attaches a fixed Ossie Pop badge to the immutable copy. These targeted corrections follow accepted decision27 and themes.md; the original layouts/branding remain. All four changed screenshots were reviewed for fit, spacing, hierarchy, contrast, alignment and realistic copy. Static review does not establish a working Publish route or public Link. Plan071 records the implementation and acceptance boundary.

## Per-Document analytics summary references — slice079

| State | Desktop 1280×800 | Narrow 390×844 |
| --- | --- | --- |
| Populated | `ohcnGWDzxU` | `-DsoPKKE2r` |
| No Links | `xATiMIh-Kr` | `1NSnr2VEAu` |
| Loading | `QQ8lLWkzr2` | `f1pnVwZlh6` |
| Request failed | `HCe4wG-0cP` | `lLlS_lDhqg` |

All eight new actual frames were screenshot reviewed for fit, spacing, hierarchy, contrast, alignment, realistic synthetic content and brand; no existing reference frames were changed. The original purple octopus, Ossie Pop typography/tokens and separate theme-swappable chart art remain. The populated example sums independent Link A 3 started/1 completed and Link B 1 started/1 completed to 4 Views, 4 Started, 2 Completed and weighted 50% completion. Publication timestamps lead row labels; Link actions/count metadata and empty/retry controls fit their exact viewports. Loading/failure never claim unknown zeros. Generic permission references remain reusable; these frames establish no new security policy.

These are static design targets, not runtime or authorization evidence. The UI intentionally uses a generic heading until current Document identity is verified and keeps Apply available to supersede an older read. Runtime reporting retains full accessible rows and bounded daily tables rather than treating the artboard as a scrolling implementation. [Plan079](../plans/079-document-analytics-summary.md) records the separate measured 1/1/1 runtime fixture, source/cleanup proofs and scoped accessibility/automation limits. Demo summaries/analytics and broader distribution work remain required.

## Organization appearance recovery references — slice080

| State | Desktop 1280×800 | Narrow 390×844 |
| --- | --- | --- |
| Initial loading | `z75c3rFjx-` | `PPMlFXU0Pp` |
| Initial read failed | `R2jZlQcf3F` | `W9yHbVnsra` |
| Admin role lost, preview retained | `erEj6L-TJK` | `Ceh_lg7OA6` |
| Concurrent update, fresh review | `baLSaJcDGz` | `7u8FmyCDBQ` |
| Exact unknown operation, Check status | `4Y7X2qZFbJ` | `NimQOpWpcs` |
| Font unavailable, Save blocked | `-kL1oePvqz` | `teBcAxhVyl` |

Loading and failed initial reads withhold Current preset/font claims; shape-matched placeholders retain the settings composition, and failure offers Retry. Role loss retains the local Midnight Signal preview, explains Member authority, disables Save and keeps Cancel/Reload saved reachable. Concurrent review shows freshly confirmed Citrus Field as Current while preserving Midnight Signal as Preview; Save requires explicit review of the fresh revision.

Unknown outcome retains the exact attempted preview and offers Check status while Save and Cancel remain blocked. Its copy separates the recovered operation outcome from the fresh read needed to confirm latest appearance. Font failure explicitly labels the readable system fallback as different from the selected Sora + Manrope pair, disables Save and retains Cancel/Retry fonts. Confirmed publication context uses Ossie Pop and its default Bricolage Grotesque/DM Sans pair in these synthetic examples; an Admin publication change restyles existing Links without changing immutable content.

All twelve new actual renders were screenshot reviewed for fit, spacing, hierarchy, contrast, alignment, realistic content and logos. Original octopus and established Ossie Pop/settings control anatomy remain; no existing frames were edited. Desktop footer clipping was corrected before handoff, and the narrow font-failure composition keeps all three actions visible. These static references do not prove runtime recovery, permissions, font availability, keyboard behavior or accessibility. [Plan080](../plans/080-organization-appearance.md) records separate implementation and browser acceptance evidence.

## Demo analytics summary references — slice083

| State | Desktop1280×800 | Narrow390×844 |
| --- | --- | --- |
| Populated | `vglsWZ7nzx` | `vU61DLBotS` |
| No Links | `QOyB_e1_7v` | `a6ZPb_XRE9` |
| Loading | `_HQM4rNOKU` | `xdwtJwJN_h` |
| Request failed | `upanesSuwC` | `7TnBTl8o1D` |

Root personally screenshot-reviewed all eight. Existing frames remain untouched. The new references use the approved Document summary composition, original octopus/separate SVG state art, real UTC labels, independent Link rows and weighted explicit-Finish completion. Unverified loading/failure headings expose no Demo title or totals. Runtime keeps Apply available to supersede an older request, refining the disabled loading mockup. These static4views/4started/2completed figures are separate from later native fixtures; see [plan083](../plans/083-demo-summary-project-analytics.md).

## Existing Document capture destination references — slice088

Destination ready: `Z-i5G2tDQV` (380×600), `XwYWqsQuhm` (320×568). Fresh Finish review: `aPjh-7X8Xw` (420×800), `ZfAXfMrfsJ` (320×844). Root inspected all four actual screenshots with the original octopus, shared control anatomy, readable named Content/Section/gap and reachable primary actions. Ready freezes the selected target before Start; review explicitly checks that same destination before adding four confirmed Steps. These are static adaptations, not shipped Finish or authorization evidence. Remaining failure/recovery/empty/loading states and Demo variants are separate work; [plan088](../plans/088-existing-draft-capture.md) records scope.

Initial loading: `9WBJdL1jfw`/`ZpbhT9f125`; initial read failure: `3461h8VOaJ`/`B5jhoDagfB`, at380×600/320×568. Root visually inspected both pairs. Known connected scope remains separate from unverified Content/Section/gap; Start stays disabled, and failure offers explicit Retry without empty-collection or fallback claims. These are four additional static targets; they do not establish API authority, current eligible results or actual recovery.

Confirmed eligible empty: `BjPBheMFRv`/`UjleIWpqFq`; literal-search no-match: `glX8hH8WwJ`/`6qjSWtljz_`, at380×600/320×568. Root personally inspected all four. Empty explicitly offers New Document without switching modes; no-match preserves the literal query and truthful nonempty eligible total with Clear search. No unchecked Section/gap facts or enabled Start appear. Twelve existing-Document static references are now indexed; option panels, stale/unavailable/unknown, Demo variants and runtime acceptance remain separate work.

Stale Finish review: `D9Sb5K-5Bg`/`vZZknTwJx8`; unknown Finish outcome: `ni1qayW-Bn`/`IfrNKYXz8p`, at420×800/320×844. Root personally inspected all four actual renders. Stale labels the previous reviewed destination and offers explicit fresh checking. Unknown distinguishes confirmed capture Steps from unconfirmed insertion, checks the same attempt and disables Add/Back/Close. Seven visual criteria pass. Sixteen static existing-Document references are now indexed; populated option panels, access-unavailable states, Demo variants and runtime/accessibility remain separate work. Manifest: `/tmp/ossie-existing-document-capture-recovery-states-088/manifest.json`.

Populated Section options: `P7VECd1Cnn`/`GuNwvHU9Sm`; exact-position options: `h3TXQf7v-g`/`eAARx69SzW`, at380×600/320×568. Root personally inspected all four and reinspected the corrected position pair. Every one of the seven example gaps is available in a bounded scroll panel; first three and an explicit scroll hint are visible. Selected/keyboard-active states stay distinct, and Start remains disabled until explicit current gap review. Twenty static existing-Document references are now indexed. Seven visual criteria pass; actual keyboard/runtime, access-unavailable and Demo variants remain incomplete. Manifest: `/tmp/ossie-existing-document-capture-options-088/manifest.json`.

## Whole Content lifecycle references — slice087

Document Delete `yOw2r680tH`/`eTkR_NDDMV`; Demo Delete `X7_sW2uggX`/`MKqZToRSnX`; Delete unknown `4WC8dojfTT`/`aEf6HF0jkD`; deleted/restorable library `kcO6ndGz8a`/`tdZbDvxMzN`; Restore confirmation `LH38SBWG33`/`r_ijbwAXl8`; Restore unknown `_lKHZZL1WO`/`GgOF08Ppwg`; deadline ended `_PeB7PyAgh`/`wnmf3Rxc15`. Root personally inspected all fourteen actual desktop1280×800/narrow390×844 screenshots. Original confirmation frames remain unchanged.

Delete names the whole Content and exact confirmation title, retained history/source and immediate private/public unavailability. Restore returns the same retained Draft, rather than choosing a historical snapshot or creating a Publication. Independent Link expiry/revocation still applies. Unknown outcomes preserve the exact proposal/operation, expose Check and disable repeat mutation/dismissal. Deleted library provides search, match range and pager; ended recovery keeps metadata while disabling Restore. Counts and1October→31October2026 UTC timeline are illustrative.

Eight additional root-inspected renders: initial loading `W6Olc5k7RX`/`CjeJ5ih0_B`, initial failed read `uGFbqN-8RR`/`TqFxe2Ha_m`, stale Delete `TvbZeNsqML`/`RK6wPSq1i4` and confirmed Restore `L3U3kFSpXC`/`iYIRmYxYs_`. Loading/failure withhold unverified titles/counts even behind the dialog; Retry is a fresh read. Stale Delete preserves the typed proposal and requires explicit fresh review without sending deletion. Confirmed Restore retains the same source and independent Link restrictions with Open/Shared Links actions; the corrected narrow card fits844px. Additional Demo/Restore-specific failure/stale variants remain incomplete. These twenty-two static references do not prove runtime recovery, source integrity, permission, numeric contrast or accessibility; see [plan087](../plans/087-content-lifecycle.md).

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

The twelve desktop/narrow review, confirmed, unknown, stale, pending and definite-rejection frames are indexed in [Document block duplication references](design-reference.md#document-block-duplication-references). Root inspected the actual Doop renders. They are design targets; runtime and database acceptance remain in [plan094](../plans/094-document-block-duplication.md).

### CTA placement and lifecycle review

Local placement `PuJz6-dyFh`/`uGFr2cqR9P`, exact uncertain Check
`bittNvE3PQ`/`NQLVRkbaiz`, and full retained Delete
`SRg1Ik0AuL`/`T2Rw4e2krv` are actual-render-reviewed desktop/narrow pairs.
Narrow placement keeps the stage visible; reviews pin their actions. Details and
static/runtime boundaries are in [the design reference](design-reference.md#cta-placement-and-lifecycle-review--slice100).


### Demo Highlight outline references

Selected outline desktop `JYkZjSPN4_` and narrow `xqws2o6d6_` are actual-screenshot-reviewed populated targets. [Design reference](design-reference.md#demo-highlight-outline-references--slice101) records the corrections and static/runtime boundary. Dedicated authoring and remaining states are pending.

## Highlight101 recovery references

Root inspected all eight actual screenshots. Fit: fields/help and44px footer actions clear the frame edges. Spacing: compact appearance and position groups remain distinct. Hierarchy: state heading precedes retained proposal. Contrast: theme ink and explicit warning/error treatments remain readable. Alignment: repeated three-option/four-coordinate rows share edges. Realism: Website redesign, named Screen and current saved comparison. Brand: original octopus/Ossie Pop. These static references establish target anatomy; they do not prove mounted behavior.

| Frame | IDs | Reviewed scope |
| --- | --- | --- |

| Demo Highlight · unknown Save · desktop/narrow | `oe2oixOGFV` / `phZuH4-rcX` | 1280×800 / 390×844. Locked full proposal, explicit Check outcome and disabled Cancel; no resend. |
| Demo Highlight · stale review · desktop/narrow | `yQXDnoSyyy` / `GBbwU0x36l` | Retained proposal, current saved comparison, explicit fresh review. |
| Demo Highlight · invalid geometry · desktop/narrow | `f85U3OZ1nT` / `CckixfKBwF` | Source-bound error, named Width focus/help and unavailable Save. |
| Demo Highlight · definite failure · desktop/narrow | `fbnytnNcxz` / `06pYKDaIHV` | Retained fields, truthful failure, explicit Retry review. |

Highlight Delete adapts inspected destructive CTA frames `SRg1Ik0AuL` / `T2Rw4e2krv` with the Highlight selected references `JYkZjSPN4_` / `xqws2o6d6_`. It presents full literal visual payload and exact mixed gap, without CTA destination fields. No dedicated Highlight Delete frame is claimed.

## Demo Text note populated references — slice102

Desktop `4ds0u2_3JY` and narrow `ped6mZ5HuG` are actual-screenshot-reviewed
1280×800/390×844 targets for long rich captions and independent local position
proposals. [Design reference](design-reference.md#demo-text-note-populated-references--slice102)
records the corrections and static/runtime boundary.

Dedicated Create/Delete and recovery frame pairs are recorded in
[the authoring reference](design-reference.md#demo-text-note-authoring-and-recovery-references--slice102).
All16 actual desktop/narrow screenshots are root-reviewed; mounted acceptance
remains pending.

Dedicated Note position Save pending references AgqcTqX_7M/DYRwty_L_P and unknown
references55n04_YRls/8DeNRZJkTO complete twenty authoring/recovery frames. Root
reviewed both widths; disabled fields/dismissal and enabled exact Check remain
distinct, with scrolling content and fixed44px actions. These are static targets;
plan102 separates synthetic browser proof from pending full parent/SQL acceptance.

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

## Compact Workspace menu — slice118

Desktop `2294K6rpkZ` and narrow `pwtCbXZZG4` extend Projects
`bAhw9tDVCe`/`UmcHvWpQRh` with an open Workspace menu. Organization search,
labeled Select, Create Organization, Appearance, Admin Invitations, account name,
Sign out and Done use the established shared-control anatomy. Narrow controls
fit within an inset scrolling Dialog; fixed bottom navigation remains behind it.
Existing frames are preserved. Static design targets, not runtime permission or
navigation evidence; see [plan118](../plans/118-compact-workspace-shell.md).
# Complete Demo Text note reading — slice152

Root reviewed additive desktop `rbfgHViDDy` and scrolled narrow `-nG_pC_hQJ`.
Complete rich captions and empty-body titles follow the existing instruction in
normal flow. Original branding and earlier frames remain intact. Static fit and
visual hierarchy are distinct from [plan152](../plans/152-demo-caption-readability.md)
native behavior and conservation proof; Crop rules remain unresolved.


## Empty-Step one-screenshot capture — slice160

Portal preparation: `e0Ydv-X04j`/`witukkJBUv` (1280/390). Extension pairs at
380/320: Take `LIFWEAkoXZ`/`Kh528br1zx`; confirmed return to review
`M447ax3iNz`/`6a4JqMPZv7`; unknown Check-before-Retry `gZlFAMHq-9`/`XnwAEGQ1Md`;
unavailable target `ArbWb2Z70-`/`OtdsjP5DS6`. Root inspected all actual renders.
Portal original capture Return check failure uses `6AAPKb5tsr`/`Jkyuqw97OO`
(1280/390), inspected by the Portal owner. Retry retains the original capture and
Step; Close exits without Library fallback. Successful Return uses031 comparison
`_a1ArCtvGD`/`HYXljb1788` with explicit alt/purpose and Attach.
Additive static targets preserve earlier frames and original branding. They do not
establish shipped acquisition, recovery or attachment behavior; see
[plan160](../plans/160-empty-step-screenshot-capture.md) and the review in
[design-reference](design-reference.md#empty-step-one-screenshot-capture--slice160).
