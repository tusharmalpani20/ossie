# Publication, links, embeds, exports, and analytics

Status: immutable Document Publication/private reading are accepted locally in [slice071](../plans/071-document-publication.md), and public Document Links/reading/protected media in [slice072](../plans/072-document-public-links.md). Document Embed configuration/private preview are accepted locally in [slice073](../plans/073-document-embed.md), authorized packaged HTML export/explicit Download in [slice074](../plans/074-document-html-export.md), packaged Markdown in [slice075](../plans/075-document-markdown-export.md), and reviewed PDF in [slice076](../plans/076-document-pdf-export.md). Minimal per-Link Document analytics are accepted locally in [slice077](../plans/077-document-link-analytics.md), and the Project's Document-only rollup in [slice078](../plans/078-project-document-analytics.md). The per-Document summary is implemented locally in [slice079](../plans/079-document-analytics-summary.md), which records its verification and final acceptance boundary. Public Demo playback, Share/Embed and per-Link reporting are implemented locally in [slice082](../plans/082-demo-public-links.md), which records bounded verification and verification limits. Demo summaries and combined Project rollups are implemented locally in [slice083](../plans/083-demo-summary-project-analytics.md), with bounded native acceptance and exact owned cleanup verified. Both-kind internal Link Rename is accepted locally in [slice084](../plans/084-shared-link-rename.md), with bounded native recovery, source-preservation and owned cleanup evidence. Reviewed Link duplication is implemented locally in [slice085](../plans/085-shared-link-duplicate.md), reusing the existing authorized Link Create and exact recovery protocol; its plan records bounded verification and remaining acceptance limits. The [2026-10-01 accepted decisions](accepted-decisions-2026-10-01.md) settle their initial scope; this page does not claim deployed behavior.

The [distribution interaction contract](distribution-flows.md) details the publish, Link, Embed, export, public-unavailable, and per-link analytics controls and states.

## Publish and Share

The owner reviews a draft, sees validation errors, then explicitly publishes an immutable snapshot. The Share surface has tabs for **Link**, **Embed**, and **Export**. It clearly separates draft preview from a published link and shows which Publication each link serves. A newly saved draft never alters an existing link's content; the owner must publish and create a new link for new content. The Share button opens one focused dialog or narrow sheet, not a full-page form mixed into reader content.

Link creation names the link for internal reporting, proposes a readable public slug, lets the owner edit it, uses a public audience, and accepts optional expiry. Validate slug format and uniqueness within the Project before creation; retain used slugs after expiry or revocation so an old URL cannot later open different content. Return the full URL and copy feedback. The public route is shaped like `base-url/org-slug/project-slug/share/link-slug`; the configured instance base URL supplies the prefix. The slug is not the content ULID, a hash token, or an access secret. Anyone who knows or guesses an active public slug can open it. Link management lists name, slug/URL, content title, Publication, created by/time, status, expiry, views, and actions: copy, open, rename the internal label, revoke, duplicate, and analytics. Revocation is immediate and has a confirmation stating that existing embeds using the link also stop working. Expired/revoked/not-found states share a safe public unavailable page that does not leak private content. Every Link collects the agreed minimal analytics; there is no per-Link tracking toggle.

**Accepted for initial scope:** public links only, optional expiry, immediate revocation, and no automatic link repointing when a new Publication is created. Organization-only/password links and republishing/repointing an existing link are deferred. Whether recipients may reshare remains an ordinary consequence of a public URL; no separate recipient permission model is included now.

## Embedded viewing

Each authorized published link can generate an iframe embed for Document or Demo. Embed tab offers inline size, responsive width, light/dark chrome where compatible with the current publication theme, and code snippet with Copy. For Demos, optionally offer an overlay or popup launcher code only after a safe, maintained script loader exists. The iframe respects the link's audience, expiry, and revocation. A denied embed shows a compact unavailable state and does not expose a private title. Viewport changes resize content without horizontal clipping; demo keyboard control remains inside the iframe while focused, with a clear exit/close. Provide accessible iframe title in snippet.

Any website may embed a public Link; the embedding origin does not grant access and is not collected in initial analytics. Configure public embed routes to permit framing by any host while preventing framing of authenticated portal/editor routes. Preview in Share shows the actual embed at desktop and narrow widths. Users can copy code, open a test view, and inspect errors such as revoked links or blocked framing.

## Exports

Document export includes PDF, packaged HTML, and packaged Markdown in the first release; Word/DOCX is later. Export dialog states format, page size/orientation where relevant, include cover/contents, background/image quality, and download progress/failure. Export renders the chosen immutable Publication by default; exporting a Draft is clearly labeled and requires Project edit access. HTML/Markdown packages include their referenced media rather than broken hotlinks. Stream downloads where practical; any necessary temporary output remains Project-authorized and is promptly cleaned up.

Demo distribution initially uses links and embeds. Video, audio/video, and GIF export are deferred. Do not show an enabled video-export path in the initial Share UI. Future output must not claim that interactive hotspots survive in a video.

### Remotion license decision

Remotion has public templates and a renderer that can support programmatic video output, but its own [license FAQ](https://www.remotion.dev/docs/license/faq) says it is **source-available, not OSI open source**. As reviewed on 2026-09-28, that FAQ says the Free License applies to individuals, non-profits, and teams of at most three; larger organizations need a Company License. It classifies programmatic rendering APIs/CLI and the Player as automation, with a listed Automators rate of $0.01 per render and a $100/month minimum for organizations requiring that license. It also notes separate codec patent considerations. [Templates](https://www.remotion.dev/templates) are useful implementation references; they do not change these terms.

**Implication for Ossie:** video export is deferred. Do not install Remotion in the core workspace. When video returns to scope, evaluate a fully open-source default renderer and any optional Remotion integration against then-current redistribution, self-hosting, and codec terms. This is an inference from Remotion's published terms, not a legal determination. Official references: [API](https://www.remotion.dev/docs/api), [license FAQ](https://www.remotion.dev/docs/license/faq), [pricing](https://www.remotion.dev/docs/license/pricing).

## Per-link analytics

Track each Shared Link separately, including multiple links to one Publication. A view is a successful public reader/embed load, not an editor preview or crawler prefetch. Use only a short-lived visit identifier needed to group progress and completion within that visit; do not create a persistent visitor profile. Store link ID, Publication ID, event type, step/screen ID where applicable, and timestamp. Do not collect typed text, IP-based identity, referrer, or embedding origin for initial analytics.

| Metric | Definition and display |
| --- | --- |
| Views | Count of qualifying reader/embed loads per link and period; show total and trend. |
| Progress / furthest step | Highest Document step or Demo screen reached during a short-lived viewing sequence, with count by stage. |
| Completion | Viewing sequence reaches the final step/end state; show numerator/denominator and rate. |

Project overview presentation keeps confirmed no-Link, filtered-empty, no-views, loading, failed-read and denied states separate. Link/content totals reflect status and content type; dates filter visit metrics. Only an all-status/all-type empty receipt establishes no public Links. The Project dashboard uses two primary figures, compact secondary Link/content counts, date presets with custom UTC dates, directly visible status/content filters and expandable metric definitions. These presentation changes do not alter collection, retention or metric definitions.

Analytics UI: Project overview; per-Document/Demo summary; per-Link detail with date range, views, progress funnel, and completion. State empty/no views, loading, delayed ingestion, no permission, error/retry, and revoked-link historical data. Explain what each number counts in inline help. Do not show dwell, CTA, referrer, unique-person, or session-list metrics in the initial UI.

Document-only Project→Document→Link reporting is implemented locally in slices077–079. The selected Document summary combines independent visits across its matching Links, uses weighted completed/started completion, and shows Views, Started, Completion and Completed with current matching active/total Link counts. Full filtered totals are independent of 25-row pages; UTC dates/status/page survive drilldown and Back. Each Link retains its own immutable Step funnel. Unpublished/no-Link zero, no matching Links, loading, failed reads and permission loss remain distinct. Private reads do not collect events. Per-Link Demo reporting is implemented locally in slice082 with exact immutable Publication context, independent explicit Finish completion and cumulative furthest-Screen counts. Historical revoked/expired reports remain private and authorized. Demo summaries and combined Project reporting are implemented locally in slice083 with weighted completed/started totals, explicit content-type filtering and independent25-row pages; bounded desktop/narrow navigation, recovery, permission, Share-entry and zero-state acceptance is verified in the plan. Synchronous confirmed reads do not invent delayed ingestion.

**Accepted:** retain initial analytics until the Project is purged after its 30-day soft-delete window. Project Members may read their Project's analytics. Exclude known crawler/prefetch and failed loads; describe resulting counts as estimates. There is no per-Link tracking switch or initial analytics CSV export. Do not collect typed input, IP-based visitor identity, or a persistent visitor profile. Review any applicable external consent/deployment obligations before production release without expanding the agreed collection. Embed-origin capture and session-level reporting are deferred. A service-wide analytics failure is an error/delayed state, not a user-selectable Tracking off setting.

## Self-hosting preparation

The [self-hosting contract](self-hosting-spec.md) records deployment configuration and later operational preparation. No operator UI or built-in backup workflow is part of the initial product.

One deployment can configure public base URL, database URL, and local media root. The accepted authentication direction uses opaque server-side sessions with independent random cookie credentials, rather than a ULID or a signing key as the session secret. Configure a stable environment key only if another signed payload needs one. Document installation and operator-managed backup/restore procedures before claiming production readiness; built-in backup, proxy/TLS setup, and upgrade/rollback UI are deferred. Organization records remain isolated on all server queries and media paths. The extension connects to one selected instance at a time and discovers its capabilities; no hard-coded Ossie cloud endpoint. Generated link/embed URLs use that instance's configured public base URL. Local file storage is the first implementation; no cloud account is required.

Document Step screenshot exports use explicit alternative text when present, or
the Step title when it is blank. Decorative screenshots remain silent.
The Document Download UI omits the retired source-page-link option and submits
exports with separate source links disabled. Backend export contracts retain
legacy source-link support for existing immutable Publications; new captured
Document Steps no longer acquire that separate source-link field.

## Markdown-authored bodies

Markdown body source renders in private readers, history, Publication/public
Document readers and Demo body views with the shared React Markdown/GFM renderer.
HTML and PDF export use that same renderer, including tables, lists and code.
Packaged Markdown retains literal source rather than escaping Markdown punctuation.
Raw HTML and external Markdown images are not executed/loaded in application,
HTML or PDF views; literal `.md` source may still contain that authored syntax.
Project screenshots/GIFs retain their existing authorized packaging lifecycle.
