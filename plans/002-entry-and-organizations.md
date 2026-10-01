# 002 — Entry and Organizations

Status: implemented and verified for the entry boundary below; full membership management and collection navigation remain later slices.

## Smallest useful path

Local sign-up/sign-in/sign-out, session recovery after a lost response, Organization creation and selection, and Admin-issued copied invitations with explicit acceptance. No email delivery, password reset, Projects, or content authoring in this slice.

## Boundaries and implementation

- PostgreSQL migration establishes ULID users, digest-backed random sessions, Organizations, memberships, role-fixed seven-day single-use invitations, and durable audit events. Each committed mutation and audit event share a transaction. No raw credentials in audit/logs.
- HTTP uses same-origin JSON mutations, HttpOnly SameSite cookies (Secure on HTTPS), generic sign-in errors, server validation, bounded request bodies, and fresh membership/Admin checks. Invitation visitors receive only generic availability before authentication. Concurrent accept/revoke serializes on the invitation row.
- Client composes shared Input/Field/Button/Select primitives and semantic tokens. Entry includes inline validation, preserved values, pending, network failure, and account-result checks before a repeated sign-up. Organization choice resets active context. Invitation links are shown once with clipboard/manual fallback; acceptance is explicit and existing membership cannot change role.
- Desktop entry uses the two-panel Doop composition; narrow uses one column with reachable actions. Keyboard labels, linked errors, first-invalid focus and status announcements are acceptance checks.
- Tests exercise real PostgreSQL HTTP behavior: credential/session lifecycle, duplicate account, tenant isolation, unauthorized invitation reads/mutations, acceptance/revoke/expiry races, and atomic audit records. Synthetic fixtures only.

## References and evidence

Governing documents: product-spec entry and permission sections; membership-flow; accepted decisions 1, 2, 8, 27, 29; architecture; component-atlas; themes. Doop entry, invalid, pending, failure, invitation and Organization frames are inspected before matching UI implementation. Exact inspected IDs and runtime evidence will be added at closeout.

## Acceptance

- [x] Empty deployment supports account and first Organization setup.
- [x] Session persists and sign-out revokes it; sign-in rejects wrong credentials generically.
- [x] Only the user's Organizations are returned; selection is authorized.
- [x] Admin alone creates/lists/revokes invitations; single-use, expiry and already-member rules hold.
- [x] Successful mutations have atomic durable audit records.
- [x] Desktop/narrow browser, keyboard, focused tests and `bun run check` pass.

## Verification — 2026-10-01

Six real HTTP/PostgreSQL tests passed (69 assertions, four connections, disposable schema); `bun run check` passed. Browser flow covered account creation, first Organization, invitation issue/revoke, signed-out privacy, recipient sign-up return, explicit Member acceptance, and removal of Admin controls. Desktop 1280×800, narrow 390×844, and 640×400 zoom-equivalent reflow had no horizontal clipping. Keyboard Select/Escape and confirmation focus return passed. Axe reported no violations on account invalid/workspace/unavailable routes; missing invitation landmark was fixed. Browser found narrow Dialog clipping; shared positioning now fits 0–390px.

Actual Doop screenshots inspected: `AeT0Fx_4sD`, `f9v_7vs3gm`, `6eRCguH7oV`, `L6lLDMj5FU`, `Wk5w01SXE8`, `Xi-mcPkxY2`, `KDKrVldajp`, `GdO8X1Y7gM`, `e3GY5vueEQ`, `MUEFjDlK-F`; invitation `UhUz1SlleQ`, `sreW0se9G-`, `HioKRYmY37`, `2fWsTRkaOx`, `-Pc6Kt3BXu`, `tx0DXQ1IDb`, `93Ky7cOk_X`, `axr4ETw5J8`, `LAgtwLoIVU`, `sFewtDCDFO`, `BurJZQj3Ip`, `SZesrvRxGi`.

Deviations: Organization slug is explicit despite older frame omitting it. Fixed seven-day invitations supersede older configurable-lifetime proposals. Raw URLs are shown once; digest-only persistence prevents copying after refresh. The temporary Organization landing labels Projects as upcoming rather than fabricating a shipped Project collection. Invitation pagination/windowing, full theme QA and member management remain next work; no overall product-completion claim.
