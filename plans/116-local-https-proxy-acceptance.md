# Local production entry behind HTTPS proxy

Status: implementation and acceptance in progress.

## Purpose and scope

The original goal requires a tested self-hosting recipe before release claims.
Plan089 covers startup and plan112 stopped-source backup/restore. The current
production entry has not been exercised through TLS termination and a real
reverse proxy with browser/authenticated collaboration/public distribution.
Verify that path using the already installed nginx, Bun and PostgreSQL. This
is local release evidence, not a public deployment, operator UI, automatic
certificate setup, or supported production-platform declaration.

Governing sources: product.md, product-spec.md roles/tenant boundaries,
authoring-spec.md shared persistence/media, distribution-spec.md exact immutable
Publication/Link/Embed and framing, architecture.md startup/collaboration, and
self-hosting-spec.md configuration/required proof. Preserve all existing native
extension permission boundaries; HTTP capture setup is not installed recording.

## Path and safety

Operator provisioning creates one independently named empty
ossie_https_116_<32hex> database on local PostgreSQL, with installed ulid. The
opt-in test accepts only that exact name family/local target, never the main
DATABASE_URL. Root retains private credentials in an owned0600 file and validates
cleanup separately. Start actual index.ts with explicit production environment,
private media directory and configured HTTPS loopback origin; its normal startup
must apply the complete current migration ledger and start real collaboration.

Run nginx foreground as the current unprivileged user with only owned temporary
configuration, PID, logs and ephemeral certificate/key. Preserve Host, Origin,
WebSocket Upgrade and request bodies. Certificate trust is tested with an explicit
owned certificate/CA in the HTTP client; any isolated browser certificate bypass
must be stated separately. Never alter system nginx, browser trust, user tabs,
firewall, main database or existing media. No new proxy trust/security policy is
inferred from an Open item.

Verify clean readiness and real signup/Organization/Project/invitation URLs,
secure session cookie flags, protected upload/media, tenant denial, wrong-Origin
refusal, authenticated wss native edit persistence, immutable Publish/Link and
public reader/Embed/media through the configured origin. Verify portal hashed
assets/font/data notices and private/public framing headers survive proxying.
Inspect native desktop/narrow where feasible against existing actual Doop
references; add no new UI merely for this acceptance fixture.

Root reviews implementation/evidence and reruns focused acceptance plus required
checks. Close providers/browser/proxy/Bun child/pools and remove all owned temporary
media/certificates on every path; root separately drops only the named disposable
database after verifying connection retirement. Keep small local commits.

Broader production support, public certificate issuance, installed extension
capture/reconnect, ongoing disk-full/database-down/migration-failure gates, all
themes/devices and Crop editor/player remain required. The full goal stays active.
