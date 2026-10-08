# Local production entry behind HTTPS proxy

Status: bounded local production-entry HTTPS acceptance verified; full release remains unfinished.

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

## Result and evidence

Root's independent settled run passes1 test/82 assertions in3.69s, including
actual UI sign-in and explicit Organization selection, App and anonymous Demo
Embed at1280×844 and390×844 with no horizontal overflow. The loaded original
has800 source pixels; public title/content remains the exact published copy
after a later wss Draft edit. Secure cookie flags, wrong-Origin refusal,
tenant/protected media denial, original-byte hashes,72 migrations, font/data
notices, hashed built assets and public/private framing survive nginx.
Required `bun run check` passes; the existing Vite chunk-size warning remains.

The exact recipe first reproduced nginx's attempted system temporary directory
creation failure. Explicit operator-owned temp paths correct that local setup.
Earlier stdout-reader setup failure was a harness defect. A later native test
wait wrongly expected the earlier API session's active Organization to carry
over into fresh UI sign-in; actual new sessions correctly select none. Precise
diagnostics establish a later wait timeout, superseding the initial incorrect
browser-opening diagnosis. The corrected test uses the real Organization picker.
No product change or authentication bypass was needed.

Root inspected settled local screenshots and actual Doop populated Projects
`bAhw9tDVCe`/`UmcHvWpQRh` and public Demo `7kLrK0qqke`/`V_P_Ui8sU0`.
Shared purple brand/tokens and narrow wrapping are present. Existing App
navigation/filter composition is much taller than Doop's compact narrow target;
player Finish/chapter controls also occupy more space. This slice changes no UI
styling and does not claim complete layout conformance or all-theme acceptance.

Evidence: `/tmp/ossie-https-116-root-final.log`,
`/tmp/ossie-https-116-workspace-check.log`,
`/tmp/ossie-https-116-cleanup.log`, and settled screenshots/result at
`/tmp/ossie-https-evidence-116-mqzjCa/`. Earlier exact temp-path red:
`/tmp/ossie-https-evidence-116-KziWRx/nginx-stderr.log`.
All owned listeners/processes/browser/certificates/media are retired; root dropped
the exact disposable database after checking no other connections and removed
its private credential directory. Independent cleanup verifies main72/latest072,
zero disposable databases and zero collaboration lease holders. No main data,
system configuration, user browser or remote deployment changed.

See [local HTTPS reference](../docs/local-https-reference.md) for exact runtime,
configuration, rerun and trust/network-isolation limits. Commits remain local.
