# Publication, links, embeds, exports, and analytics

Status: design target. Public-access semantics marked **Open** are proposals until agreed before implementation.

The [distribution interaction contract](distribution-flows.md) details the publish, Link, Embed, export, public-unavailable, and per-link analytics controls and states.

## Publish and Share

The owner reviews a draft, sees validation errors, then explicitly publishes an immutable snapshot. The Share surface has tabs for **Link**, **Embed**, and **Export**. It clearly separates draft preview from a published link and shows which Publication each link serves. A newly saved draft must never alter a link's content without an explicit publish/repoint action. The Share button opens one focused dialog or narrow sheet, not a full-page form mixed into reader content.

Link creation names the link for internal reporting and chooses audience (public or Organization-only proposal), optional expiry, and a per-link tracking toggle if policy allows. Return a URL and copy feedback. Link management lists name, content title, Publication, audience, created by/time, status, expiry, views, and actions: copy, open, rename, revoke, duplicate, and analytics. Revocation is immediate and has a confirmation stating that existing embeds using the link also stop working. Expired/revoked/not-found states share a safe public unavailable page that does not leak private content. Public token values are unguessable and distinct from ULIDs.

**Open:** public versus Organization-only policy, password links, link refresh/repoint semantics, expiry default, and whether recipients may reshare. Initial screens must label unresolved choices as proposals in handoff notes; do not imply they are already secure implementation behavior.

## Embedded viewing

Each authorized published link can generate an iframe embed for Document or Demo. Embed tab offers inline size, responsive width, light/dark chrome where compatible with the Organization theme, and code snippet with Copy. For Demos, optionally offer an overlay or popup launcher code only after a safe, maintained script loader exists. The iframe respects the link's audience, expiry, and revocation. A denied embed shows a compact unavailable state and does not expose a private title. Viewport changes resize content without horizontal clipping; demo keyboard control remains inside the iframe while focused, with a clear exit/close. Provide accessible iframe title in snippet.

The embedding website origin may be recorded in analytics after privacy review; it does not grant access. Content Security Policy and frame restrictions must be configured deliberately for embeds. Preview in Share shows the actual embed at desktop and narrow widths. Users can copy code, open a test view, and inspect errors such as revoked links or blocked framing.

## Exports

Document export: PDF first. Also design options for HTML and Markdown; Word/DOCX is a later optional format because rendering and asset packaging need dedicated verification. Export dialog states format, page size/orientation where relevant, include cover/contents/source links, background/image quality, and download progress/failure. Export renders the chosen immutable Publication by default; exporting a Draft is clearly labeled and requires Project edit access. Exports should embed or package media rather than produce broken hotlinks.

Demo export: link and embed are primary. A downloadable video/GIF is optional, not a required dependency for core viewing. If offered, users select viewport, aspect ratio, narration/audio only when separately supported, per-screen timing, and output format; show rendering queue, progress, failure, retry, and final download. A static screenshot slideshow is an honest alternative when a fully animated recording is unavailable. Do not claim interactive hotspots survive in MP4/GIF.

### Remotion license decision

Remotion has public templates and a renderer that can support programmatic video output, but its own [license FAQ](https://www.remotion.dev/docs/license/faq) says it is **source-available, not OSI open source**. As reviewed on 2026-09-28, that FAQ says the Free License applies to individuals, non-profits, and teams of at most three; larger organizations need a Company License. It classifies programmatic rendering APIs/CLI and the Player as automation, with a listed Automators rate of $0.01 per render and a $100/month minimum for organizations requiring that license. It also notes separate codec patent considerations. [Templates](https://www.remotion.dev/templates) are useful implementation references; they do not change these terms.

**Implication for Ossie:** bundling Remotion as a required renderer in a fully open-source, self-hosted product could impose conditions on downstream operators. This is an inference from Remotion's published terms, not a legal determination. Keep video export optional and isolated, do not install Remotion in the core workspace now, and seek explicit license clarity for OSS redistribution and hosted/self-hosted commercial operation before shipping. Record the chosen version, license obligations, codec considerations, and a fallback renderer in the implementation decision. Official references: [API](https://www.remotion.dev/docs/api), [license FAQ](https://www.remotion.dev/docs/license/faq), [pricing](https://www.remotion.dev/docs/license/pricing).

## Per-link analytics

Track each Shared Link separately, including multiple links to one Publication. A view is a successful public reader/embed load, not an editor preview or crawler prefetch. Session grouping uses a random short-lived identifier; do not collect raw typed input or capture content from recipient pages. Store link ID, Publication ID, anonymous session ID, event type, step/screen ID, timestamp, and optional coarse referrer/embedding origin after privacy review. Avoid IP-based identity in the product analytics model.

| Metric | Definition and display |
| --- | --- |
| Views | Count of qualifying sessions/loads per link and period; show total and trend. |
| Unique sessions | Distinct anonymous session IDs in selected period; clearly label as estimate, not people. |
| Progress / furthest step | Highest Document step or Demo screen reached per session, with count by stage. |
| Dwell | Foreground-visible time on each step/screen; pause when page hidden, capped to avoid idle inflation. Show median and total where useful. |
| Completion | Session reaches final step/end state; show numerator/denominator and rate. |
| Drop-off | Sessions whose furthest step is a given stage; do not equate tab closure with explicit rejection. |
| CTA clicks | Count by CTA ID and destination type, with link attribution. |
| Source | Referrer/embedding origin if available and permitted; display Unknown when absent. |

Analytics UI: Project overview; per-Document/Demo summary; per-Link detail with date range, totals, progress funnel, per-step dwell heat map/table, CTA table, and session list if privacy policy permits. State empty/no views, loading, delayed ingestion, no permission, error/retry, and revoked-link historical data. Explain what each number counts in inline help; allow a CSV export only after privacy and role review. Never infer an exact individual visitor identity from anonymous sessions.

**Open:** retention duration, consent/opt-out policy, embed-origin capture, bot filtering, and whether project Members can see session-level data. Self-hosted operators must be able to set retention and disable collection. Designs should include a tracking-disabled state.

## Self-hosting preparation

The [self-hosting contract](self-hosting-spec.md) expands deployment configuration, operator health, backups, tenant isolation, failure states, and release proof.

One deployment can configure public base URL, database URL, local media root, signing/session keys, allowed extension origins, and trusted proxy behavior. Publish a documented install/migration/backup/restore path before calling the app self-hostable. Organization records remain isolated on all server queries and object storage paths. Extension settings accept an instance URL and discover that instance's capabilities; no hard-coded Ossie cloud endpoint. Generated link/embed URLs use that instance's configured public base URL. Local file storage is the first implementation, with a future adapter boundary for object storage; no cloud account is required.
