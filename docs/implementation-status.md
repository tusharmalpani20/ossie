# Implemented behavior

Updated 2026-10-01. Specifications and Doop frames remain targets unless listed here with runtime evidence.

## Foundation and entry

Shipped in this checkout: Bun workspace/server, React portal/extension scaffold, shared themed controls/fonts/brand assets, local PostgreSQL ULIDs, local sign-up/sign-in/sign-out, digest-backed opaque sessions, Organization creation and selection, and Admin-created copied invitations with explicit acceptance and revocation. Server-side Organization isolation and invitation permissions are enforced. Successful account, session, Organization, membership creation, and invitation changes persist their audit events in the same transaction.

Passwords currently require 12–128 characters; sessions have a 30-day absolute lifetime. Production cookies require HTTPS; local loopback development can use HTTP. Invitation links are role-fixed, single-use, seven-day credentials shown only at creation; accepting as an existing member consumes the credential without changing their role. Uncertain entry/invitation results offer authoritative checks before another mutation. Organization setup includes an editable URL slug as required by the accepted decision.

Evidence: six real HTTP/PostgreSQL tests, 69 assertions, using a disposable isolated schema and four connections; `bun run check`; actual Chromium account → Organization → invitation → new recipient sign-up → explicit acceptance → restricted Member view; server-confirmed revoke; 1280×800 and 390×844 screenshots; keyboard role Select and confirmation focus return; 640×400 reflow (equivalent CSS viewport to 200% desktop zoom). Accessibility checks found no violations on final account invalid, workspace, and unavailable-invitation states. A clipped confirmation sheet and missing invitation main landmark were found and fixed in shared/UI code.

## Remaining ordered work

Projects and collection navigation, membership management and ownership guards, Project lifecycle, Media Library, extension authentication/capture/recovery, Document and Demo collaboration/authoring/history/redaction, Publications/Links/readers/embeds, Document exports, minimal analytics, appearance settings, and verified self-host deployment remain unimplemented. The extension is still a scaffold. No production-readiness claim is made.

The current Organization/invitation landing is an entry slice, not the full Organization overview. Its invitation list is not yet server-paginated/windowed; the common collection pattern belongs to the next slice. Only the default theme is exercised in these browser checks; six-preset appearance verification remains outstanding. Synthetic browser fixtures remain only in the local development database, never as production seed data.
