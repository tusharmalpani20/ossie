# Document Embed configuration — slice073

Status: implementation started; not accepted or deployed. Slice072 remains the accepted public Link foundation.

## Purpose and boundaries

Add a functional Embed tab alongside Link in the existing Document Share dialog. An authorized Project reader chooses an existing Link and sees its recorded immutable Publication, status and expiry. Only existing Owner/Admin Link actions mutate distribution records; configuring an iframe is browser-local and must not change Draft, Publication, Link target, History, Undo or media claims. Export, analytics ingestion, Link rename/duplicate and Demo distribution remain subsequent slices.

Follow product, authoring, distribution, architecture, theme and component-atlas contracts and accepted decisions19–28. Actual inspected Doop frames: RHVYlXoe4Z and woWrV2UawR (Document Embed desktop/narrow), iUZK3CzeZ5 (invalid dimensions), oltBmjnWAu (blocked preview), UfpbECISjN and 7WL7ofkn1K (responsive/fixed controls and test action), _y8a1_ZzD2 (compact unavailable), v-MVMcg-qU (compact Document reader). Inspect remaining matching state/control frames before their UI is implemented. Sample values and view counts are not application data.

## Server and security

Reuse the Link's exact Publication materializer, fresh active/expiry/revocation gates and verified media. Add authenticated read-only preview API/media routes under the Content/Link scope with fresh Project read authorization and final session validation. No migration or durable preview token is required. Preview responses expose only the reduced reader payload.

A separate authenticated preview viewer shell may be framed only by this portal origin (`frame-ancestors 'self'`, `SAMEORIGIN`). Existing portal/editor shells remain denied; malformed preview paths must not receive this exception. The viewer has no portal/editor controls. Public readers remain embeddable by any website and use the existing public Link authorization. Preview/test traffic uses private endpoints and stays separate from future public analytics; no public query flag disables counting. Public snippets use the configured public base URL; authenticated previews use the portal origin.

## Client and shared controls

Reuse the existing reader and shared controls. Install/adapt the checked Neobrutalism Tabs registry control into packages/ui when used, with existing Base UI and semantic tokens. Split the Share panel along meaningful responsibilities before approaching the source-size limit. Preserve entered Link proposals across tab changes; pending or unknown writes continue to block unsafe navigation.

Embed configuration offers responsive width/default16:9 aspect ratio and explicit fixed dimensions (width320–4096px, height240–4096px), descriptive title1–255 characters, and compatible current/light/dark chrome. Defaults are responsive and960×540 fixed dimensions. Responsive embeds retain a240px usable minimum height; warn that fixed width can overflow its host. This adapts Doop's sample560px height to the distribution aspect-ratio contract. Chrome affects viewer controls only; current publication theme and fonts stay authoritative.

Generate escaped iframe attributes with no arbitrary HTML or source URL input. Show the exact selectable snippet, confirm only actual clipboard success and handle denial. Actual authenticated iframe preview and isolated private Test view share the chosen active Link gate. Third-party public snippet acceptance is checked separately. Compact reading retains Contents, Scroll/Slides, keyboard navigation, media retry and zoom; initial mode remains Scroll.

## States and acceptance

Cover no Publication/no Link, read-only, loading, stale Link review, revoked/expired/unavailable, invalid dimensions/title, offline, retry, clipboard denial and framing/mixed-content guidance without exposing private detail to public visitors. Narrow layouts stack preview and fields with usable controls. Bound any viewer-to-parent status messages to exact origin, iframe source and current Link scope; late frames cannot update a newer preview.

Write focused failing tests for escaped snippet/configuration contracts, exact preview scope/authorization/media and strict shell framing classification before implementation. Run affected tests and `bun run check`. Inspect real desktop/narrow browser layouts, keyboard behavior and compact iframe viewing. Verify expiry/revocation/access loss in mounted previews and public third-party frames, recovery without resetting confirmed navigation, and unchanged immutable records/media. Record exact evidence and limitations before acceptance. Keep small focused local commits; GitHub push remains pending authorization following earlier automatic review rejection.
