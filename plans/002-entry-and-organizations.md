# 002 — Entry and Organizations

Status: in progress. Foundation alone is currently shipped.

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

- [ ] Empty deployment supports account and first Organization setup.
- [ ] Session persists and sign-out revokes it; sign-in rejects wrong credentials generically.
- [ ] Only the user's Organizations are returned; selection is authorized.
- [ ] Admin alone creates/lists/revokes invitations; single-use, expiry and already-member rules hold.
- [ ] Successful mutations have atomic durable audit records.
- [ ] Desktop/narrow browser, keyboard, focused tests and `bun run check` pass.
