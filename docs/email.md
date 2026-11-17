# Invitations and password recovery

Ossie can send Organization invitations and password-reset messages through
Resend. Copied invitation links, signup and sign-in continue to work without
email configuration. No email webhook is required for sending.

## Configuration

Set server-only values in the ignored `.env.local` file:

```dotenv
PUBLIC_BASE_URL=http://localhost:5173
RESEND_API_KEY=your-send-enabled-key
EMAIL_FROM="Ossie <notifications@ossie.io>"
EMAIL_TOKEN_KEY=your-64-character-hex-key
```

Use the actual canonical HTTPS portal origin in production. Local development
uses the Vite portal origin, rather than the API port. The sender domain must be
verified in the intended Resend account. Each self-hosted installation supplies
its own configuration; no shared cloud key is bundled.

Generate the encryption key once with `openssl rand -hex 32`. Keep it stable and
back it up securely, separately from the database. Queued links are encrypted
with this key; replacing it prevents those queued messages from being decrypted.
Existing delivered links validate against their stored digests. Never commit
keys, passwords, complete action URLs or database dumps.

The server starts its email worker after successful startup. Restart it after
changing environment settings. Do not start a second standalone worker.
`RESEND_WEBHOOK_SECRET` remains reserved for future delivery callbacks; leaving
it blank does not prevent sending. Current status confirms queue processing or
provider acceptance, not inbox delivery.

## Email branding

Both HTML templates show the existing purple Ossie octopus beside the wordmark.
The PNG is embedded as a CID attachment, with no external image request or
public asset URL. Email clients may hide images or show the inline image as an
attachment; the wordmark, instructions, action button and plain-text version
remain usable. The HTML version shows the action button without a repeated raw
URL; the plain-text version retains the URL for copy/paste. Button destinations
come from the installation’s `PUBLIC_BASE_URL`, not a fixed hosted domain.
New queued messages freeze the image with the encrypted payload
so retries retain identical provider content. Previously queued messages retain
their original design.

## Invitations

Organization Admins can enter an optional recipient email while choosing the
invitation role. Leaving it blank creates the existing manually copied link.
Entering an address queues an email and binds acceptance to that account email.
The recipient signs up or signs in before explicitly accepting membership.
Invitations do not create a password, change an existing member's role or assign
Project access. Links remain single-use and expire after seven days.

Invitation creation, its audit record and its email queue entry commit together.
Repeating the same creation operation does not create another email. A queued
result does not mean the message reached the inbox. Revoking an invitation stops
its link and cancels unsent delivery; an email already submitted to the provider
cannot be recalled. Replace expired/revoked invitations with a new invitation.

## Password recovery

The sign-in form links to `/forgot-password`. The same confirmation is returned
for existing and missing accounts. A valid request for an existing account
queues a one-hour reset link. `/reset-password#token=…` captures the token into
memory and removes the fragment from browser history. Reloading that cleaned
page requires reopening the email link.

Submitting matching passwords of 8–128 characters consumes the token once and
updates the password. All portal and extension sessions and pending extension
approvals are revoked in that transaction. The user signs in again; reset does
not create a session. Requesting a new reset supersedes previous reset links.
Signed-in password changes also invalidate outstanding reset links.

Recovery requests allow five attempts per email/token and 30 per server-observed
client address in 15 minutes. Forwarded headers do not select that address;
clients behind a reverse proxy share its observed-address bucket. The server applies its normal
same-origin JSON request validation. Tokens use independent random credentials;
only their digests authenticate acceptance. Email links and rendered messages
are not written to application logs or audit summaries.

## Delivery and verification

The PostgreSQL outbox survives server restarts. A leased worker sends outside
the database transaction, uses stable Resend idempotency keys, and retries
transient failures up to five attempts, with exponential backoff starting at
30 seconds and capped at one hour. Retries stop 23 hours after the first attempt,
within Resend’s 24-hour idempotency window. Expired, consumed and revoked links
are not newly dispatched. Failed delivery leaves the account/membership rules
unchanged. Provider failures are sanitized before logging or storing status.

Automated email tests use isolated database schemas and fake senders. They do
not use the local Resend key or send messages to real recipients. Live provider
and inbox delivery require a separately observed send to an intended recipient.

Verification on 2026-11-09: `bun run check` passed (type checks, 3,002 fast tests,
portal/extension/landing builds). The affected PostgreSQL integration selection
passed 55 tests / 911 assertions. An isolated browser fixture with an injected
fake sender exercised emailed invitation creation, recipient signup/acceptance,
forgot-password, fragment removal, reset and sign-in with retained membership at
1280px and 390px widths. Narrow recovery contrast was corrected; accessibility
checks found no violations after correction, with automated checks still unable
to resolve some shared dialog focus guards and decorative backgrounds. The local
Doop server was unavailable, so this verifies the existing application layout,
not a fresh comparison against the canvas. No real Resend email was sent and
provider credentials/inbox delivery remain unverified. Disposable schemas and the
browser fixture were removed.

The 2026-11-17 branding update adds the existing purple app-icon PNG as an inline
CID image to new invitation and reset payloads. The standalone renderer test
checks both templates and the exact original PNG bytes without a database or
provider request. Database integration reruns were refused by the test runner
because the development server held its collaboration lock; it was left running.
