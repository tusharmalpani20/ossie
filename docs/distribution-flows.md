# Distribution and analytics interaction contract

Status: immutable Document Publication and authorized private reading are accepted locally in [slice071](../plans/071-document-publication.md). Public Document Link creation/reading/revocation are accepted locally in [slice072](../plans/072-document-public-links.md); Document Embed configuration/private preview are accepted locally in [slice073](../plans/073-document-embed.md); remaining distribution interactions are design targets. This expands [distribution-spec.md](distribution-spec.md) and inherits the role matrix in [product-spec.md](product-spec.md). The [2026-10-01 decisions](accepted-decisions-2026-10-01.md) supersede older Link, analytics, and export proposals.

## One consistent object path

`Document or Demo → mutable Draft → immutable Publication → one or more Shared Links → public reader or embed → per-link analytics`.

A Link records one Project, one Publication, an internal name, a Project-unique editable-at-creation public slug, optional expiry, creator, creation time, and status. Its public URL uses the configured instance base URL plus Organization slug, Project slug, and Link slug. It is public and may be guessed; the slug is neither a ULID nor a secret access token. A used Link slug is never reassigned after expiry or revocation. An Embed presents that Link and shares its authorization and analytics identity. A Draft save does not mutate the Publication or any Link. Export chooses an explicit source: Publication by default; an authorized Draft only when clearly labelled unpublished.

Only an Organization Admin or Project Owner can publish and manage Links; there is no separate Unpublish operation initially. Project Members can edit drafts and view Project analytics and content audit history, but cannot create or revoke public Links. Public viewers see only active Link-authorized Publication content. Every server read of private Publication media, Link settings, export output, and analytics must enforce tenant/Project scope; screen visibility is not authorization.

## Publish workflow

| State | Visible content and action | Result or recovery |
| --- | --- | --- |
| Draft incomplete | Numbered validation list for title, content, media, Demo destinations, accessibility, and any policy-required field | Each item opens the exact editor location; Publish disabled until fixed |
| Draft valid | Snapshot summary: title/type, step or screen count, media count, public audience implications, changed-since-last-publication indicator | Explicit **Publish**; no auto-publish on Save |
| Publishing | Progress and a non-ambiguous pending state; duplicate submissions blocked | Retry safely after failure; no phantom Publication |
| Published | Publication identity/time, link status, next action to create or manage a Link | Saving the Draft later leaves this Publication intact |
| Newer Draft | Mark that the working Draft differs from the latest Publication | Preview the Draft; publish a new immutable snapshot |
| Permission removed | Explain lost publishing authority without erasing local unsaved edits | Return to editor or contact Project Owner |

Before confirmation, the user can inspect the public reader/embedded appearance without producing public analytics events. The confirmation names the target Document or Demo and states that a Publication is immutable. A new Publication does not retarget old Links; repointing is deferred. To stop public access, the Owner/Admin revokes each active Link; Publications remain immutable and authorized historical analytics remain until Project purge.

The pending state must disable another Publish submission and name the Working Draft being copied. After a confirmed success, show the new Publication as a separate result from Link creation, with an explicit Share next action; the saved Draft remains editable and existing Links keep their recorded target. A definite rejection must name the actionable cause for an authorized editor, preserve the saved Draft, and make no claim that a new Publication exists. When the request outcome is unknown because the connection failed after submission, do not claim success or failure or invite an unsafe second submission; first reconcile the server result, then offer the appropriate next action. Slice071 implements saved-source review, private Publish/read and exact unknown reconciliation for Documents; Document Share creation ships in slice072 and Embed configuration in slice073; Demo publication remains subsequent work.

For the Document path planned in [slice071](../plans/071-document-publication.md), required reader content means at least one substantive visible block: a named Step/Header, GIF, or non-whitespace rich text in a Text/Tip/Alert block. A Step instruction title can stand alone without optional body or screenshot. Prose-only Documents do not require a Step. Metadata, Section labels, Dividers, empty paragraphs and hard breaks alone do not satisfy this check. Hidden retained blocks and media are excluded from the Publication. Strict Draft accessibility, links and geometry still apply, and every visible referenced original must pass server verification. This defines validation intent; it does not claim a shipped Publish control.

Selecting a validation blocker from Review must return to its exact Step or Demo Screen, expose the affected field or media usage, and keep the remaining issue count and a route back to Review visible. An invalid input shows a field-level message and a form-level summary; saving or dismissing an inspector alone must not clear the blocker. Re-run validation after the repair is saved, and keep Publish unavailable until every blocker is resolved. If the actor loses only publishing authority during review, keep their authorized Draft editing and preview path, explain the role requirement, and show a definite denial only after the server confirms it. Complete Project access loss uses the separate access-removed editor state and must not expose content through the publish result screen.

## Share dialog and Link management

One focused Share dialog (narrow sheet) contains **Link**, **Embed**, and **Export** tabs. Keep title, published-copy status, and Link context visible across tabs. If no Publication exists, show Publish first and disable public Link/Embed creation with a reason; an authorized Draft export remains a separate labelled action. When the user lacks management permission, show read-only link details or an explicit permission state rather than inactive unlabeled controls.

| Link control | Form or list behavior | Validation and feedback |
| --- | --- | --- |
| Internal name | Required, editable label used in reporting, not public reader title | Empty handling; names may repeat, so show the public slug to disambiguate Links and preserve entered text after error |
| Public Link slug | Suggest a readable slug and let the creator edit it before Create; show the resulting URL as they type | Require valid format and Project-unique value; never reassign a previously used slug; explain that predictable public URLs may be guessed |
| Publication | Show exact immutable content target and publish time | No silent switch when a newer Draft exists |
| Audience | Public only in the initial release | Explain that anyone with the URL can open it while active; do not offer a private mode |
| Expiry | Optional date/time with instance time zone made clear | Reject past dates; show link expiry both in list and detail |
| Create | Pending, created URL, copy feedback | Server/network error preserves values; no duplicate Link on retry |
| Copy/Open | Copy full instance-based public URL; open the actual reader | Confirm copy; handle clipboard denial with selectable URL |
| Rename | Internal label only; public slug, Publication, access, and existing view history unchanged | Require a name; roll back an optimistic label on definite failure; reconcile an unknown result before another submission |
| Duplicate | New independently named Link with a new editable slug and chosen Publication | Require a published target; review copied access and expiry before Create; new analytics history starts empty; reconcile an unknown result before another submission |
| Revoke | Named destructive confirmation including embed impact | Pending/retry; old public slug unavailable forever; authorized analytics history remains until Project purge |

The list needs true empty, filtered empty, loading, error/retry, active, expired, revoked, and no-permission states. Show a meaningful status and absolute expiry alongside relative time. Multiple Links for one Publication remain separate rows and analytics identities. A revoked Link is never revived; restoring access requires a new Link and a fresh slug.

Rename and Duplicate are Project management actions, so the same server-side Organization Admin or Project Owner authorization applies as Create and Revoke. A definite rejection preserves the form and offers a safe retry. If the request may have succeeded but its response was lost, show a checking state and read the latest Link or Link list before allowing another write. The original Link's status must not be replaced by the progress or outcome of a Duplicate request. The [Doop screen map](doop-screen-map.md) pairs these states at desktop and narrow widths; it does not prove idempotency or permission enforcement.

## Public reader and unavailable states

A valid Link opens its immutable Publication with the Organization's **current publication theme** and its chosen font pair, reader mode, accessible media, and only viewer-safe actions. The publication theme may differ from the internal workspace theme and changes the presentation of all active Links without mutating Publication content. Public pages do not show editor controls, internal Link name, internal IDs, audit details, or Project membership. Document reader uses Contents/step navigation; Demo reader uses clear Start, next/back, chapter jump, completion, and exit behavior. Public URLs follow `base-url/org-slug/project-slug/share/link-slug`; Organization-only viewers are deferred.

For unknown, expired, revoked, or unavailable Link slugs, return a safe generic unavailable view. It can say that a link may have expired or been turned off, but must not reveal which case applies, a private title, owner identity, screenshot, or metadata. Provide Back and a neutral Ossie destination. The embed uses the same access decision and a compact generic unavailable state. Public error pages should not make analytics events for content that never loaded.

## Embed configurator and test

Embed tab operates on a chosen Link and its Publication. It shows an actual preview, responsive width/default aspect ratio, optional fixed dimensions, accessible iframe title, theme/chrome preview, and a copyable code snippet. Validate width/height against a usable minimum and warn if a fixed width will overflow the preview. On narrow screens, preview and controls stack. A test action opens the same Link in an isolated view without changing its access policy.

Any website may embed the public reader route; the host website's origin does not authorize the viewer. Authenticated portal/editor routes must remain unframeable. A revoked/expired Link must stop working in the iframe. Display blocked framing, mixed-content, unavailable Link, and offline states with reason-specific owner guidance in the configurator, while the visitor-facing embed remains generic. Demo overlay/popup launcher code stays optional until a secure maintained loader exists. Embed code must escape attributes and include a descriptive iframe title. Do not treat a Doop preview as proof that third-party embedding works.

## Export options and jobs

Download defaults to the selected Publication and shows its timestamp. Version and Format are visible; advanced settings are collapsed under Options. One Download action prepares the file and rechecks access before releasing it. An editor can choose Draft only through a visibly separate unpublished option. The first release offers PDF, packaged HTML, and packaged Markdown. PDF options include page size, orientation, cover/Contents, screenshot captions, source links, publication-theme colors/backgrounds, and output filename preview. HTML/Markdown package their referenced media and explain the resulting file/folder format. DOCX is later. Demo link/embed are primary; video/audio/GIF export is deferred and Remotion is not a core dependency.

Preview PDF opens the prepared pages with page and zoom controls. Download from the preview rechecks access and uses the same prepared file. The default PDF starts with the title and guide content, with an optional full cover page.

| Export state | Required display | Action |
| --- | --- | --- |
| Configuring | Source, format, relevant options, estimated output | Export |
| Rendering | Stage, numeric or honest indeterminate progress, output name, whether it is safe to leave | Cancel if supported |
| Success | File ready, size/format, exact download action and repeat option | Download / Done |
| Failure | Specific user-actionable cause when known, no partial-file ambiguity, unchanged source | Retry idempotently / return to options |
| Permission lost | Source and reason Export is unavailable | Return; do not expose the file URL |
| Missing referenced media | Identify the media usage to an authorized editor only | Check media; retry after repair, never omit silently |

One export request must not create duplicate downloads on retry. Stream output when practical; any temporary generated files inherit Project access and are deleted after delivery or a short bounded cleanup period. A failed export does not alter Draft, Publication, Link, or Media Asset references.

## Per-link analytics UI and counting

Date range applies to one Link by default. Label Link, Publication, content type, public status, and time zone together. Project/content summaries aggregate Links only with a visible explanation, so teams do not confuse a Link's 328 views with the Document total. Editor previews, Doop tests, crawler prefetches, and blocked Link loads are excluded. A successful reader or embed load is a view; a short-lived viewing sequence groups only progress and completion for that visit. No raw typed values, screenshots of visitors, IP identity, recipient names, or persistent visitor profiles appear in analytics.

Show Views, completion numerator/denominator, and furthest-step distribution for each Link. Use **0** for measured zero and **— / Unavailable** for a service failure or unsupported metric; no user-facing Tracking off state exists. A progress bar means highest reached step, not a deliberate decision to leave. When data is delayed, state the expected delay instead of inventing zeros. Unique sessions, dwell, CTA clicks, coarse source, and session lists are outside the initial scope.

Per-link states: populated; new Link/no views; loading; ingestion delayed; partial data; error/retry; no permission; revoked Link with historical data; expired Link; narrow. A historical Tracking disabled frame is not an initial product state. Analytics CSV export is deferred.

## Screen references and proof

Current reviewed Doop references are indexed in [design-reference.md](design-reference.md), including Share tabs, per-link populated/empty analytics, public unavailable desktop/narrow, compact embed unavailable, and PDF rendering/failure. Tracking-disabled frames remain historical; current Link copy and Demo Embed frames use editable public slugs. Other historical token-based experiments must not be used as implementation targets. These static frames establish composition and copy only. A real browser must verify focus order, screen-reader status messages, 200% zoom, reduced motion, iframe behavior, link authorization, export downloads, and analytics event boundaries with synthetic fixtures.
