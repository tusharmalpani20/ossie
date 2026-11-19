# Test commands

Use `bun run check` before committing: it runs type checking, the fast test lane,
and production builds. It does not launch browsers or connect to PostgreSQL for
integration tests. `bun run test` also selects the fast lane.

| Command | Scope | Prerequisites |
| --- | --- | --- |
| `bun run test:fast` | Portal frontend, extension, shared/UI packages and test tooling | Installed workspace dependencies; local loopback HTTP is used by a few transport tests |
| `bun run test:integration` | Server tests other than mounted/operator fixtures | Dedicated `OSSIE_TEST_DATABASE_URL` with `pgx_ulid`; built Portal for emitted-artifact checks |
| `bun run test:browser` | Mounted UI tests and native PDF/export tests, except operator capacity fixtures | Built Portal, dedicated `OSSIE_TEST_DATABASE_URL`, installed `agent-browser`/Chromium; Poppler for PDF inspection |
| `bun run test:system` | Installation, backup/restore, HTTPS, database-outage and filesystem-capacity fixtures | Each file's explicitly provisioned databases, proxy or isolated mounts and opt-in variables |
| `bun run test:all` | Every discovered test file | All normal integration/browser prerequisites; operator scenarios still require their own configuration |

The runner discovers test files under `apps`, `packages` and `scripts`, including
package build/license tests. Every discovered file belongs to one lane. New
operator-only scenarios must be added to the explicit list in `scripts/test.ts`.
Mixed ordinary/optional variants remain in their owning file: for example, the
public Demo screenshot test's wide variant requires `OSSIE_SCREENSHOT_WIDE=1`.
Skipped scenarios are not counted as verified.

## Focused checks

Arguments before `--` narrow file paths within the lane. Arguments after it are
passed to Bun's test runner. No match is an error rather than a successful empty run.

```sh
bun run test:fast document-publication-source
bun run test:integration document-annotations
bun run test:browser document-editor-chrome-mounted
bun run test:browser document-editor-chrome-mounted -- --test-name-pattern "keyboard"
bun run test:browser --list
bun run test:all --list
```

With no file filter a command runs its entire lane. Use `test:all` deliberately;
the full acceptance run remains slower than routine checks. Browser coverage is
not removed merely because a matching initial-render test exists.

## Database and browser ownership

Database/browser lanes require `OSSIE_TEST_DATABASE_URL` pointing to a separate
local database named `ossie_e2e_*`. The runner substitutes this target only in its
test child process; the application's `DATABASE_URL` and running dev server stay
unchanged. The configured test URL must use PostgreSQL at `127.0.0.1`, without
query fields or a fragment. A nondefault port is supported when explicitly
configured, so a temporary PostgreSQL cluster can run beside development.

Provision an empty dedicated database with the installed `ulid` extension and a
role allowed to create fixture schemas. Keep its credentials in an ignored env
file or the environment, never Git. For example, with the target configured in
an ignored `.env.test.local`:

```sh
bun --env-file=.env.local --env-file=.env.test.local run test:all
```

Fixtures create their own synthetic schemas and media directories. Collaboration
still has a database-wide owner lock, so server/browser files run serially. The
runner refuses an already-owned test database; use another dedicated database
rather than stopping development. Legacy fixture target guards now require the
same `ossie_e2e_*` naming boundary and the explicit configured test port. Direct
`bun test` calls must receive the isolated URL as `DATABASE_URL` as well as
`OSSIE_TEST_DATABASE_URL`; prefer the lane runner to handle that substitution.

Independent installation, outage, backup, HTTPS and capacity scenarios retain
their additional opt-ins and operator-provisioned target or namespace checks.
Routine `test:all` does not provision those destructive scenarios automatically;
skipped scenarios remain unverified.

Browser tests use named test-owned sessions and disposable synthetic data.
Build the Portal before testing a built full-App fixture. Rebuild before starting browser fixture servers; the separate Vite development
server can remain running.

## Timing and review

Each command prints its wall time and exit status. Bun can also record JUnit and
per-file durations outside the checkout:

```sh
bun run test:browser -- --reporter=junit --reporter-outfile=/tmp/ossie-browser.xml --timings=/tmp/ossie-browser-times.json --update-timings
```

The 7 November 2026 audit baseline took **59m56s**: mounted files accounted for
39m, other server files for 20m, and frontend/extension/shared files for about 56s.
It had 264 failures and 9 skips, so this is a failing-suite baseline, not an
expected healthy runtime or a performance target. Repeated browser wait
timeouts contributed materially.

Retain tests for distinct permission, persistence, recovery, peer-preservation
and accessibility contracts. Remove exact duplicates at the canonical owner,
and prune incidental copy/class serialization assertions. Repair obsolete
fixtures instead of weakening production validation or increasing timeouts.
Negative controls must fail for the intended guard; a throwing mock alone does
not prove that dispatch was prevented. Canonical/digest expectations must have
an independent oracle.

The cleanup's fast-lane verification passed **2,976 tests across 436 files in
68 seconds**. This measures the fast tests, not type checking/builds or the full
acceptance suite. Three exact duplicate cases were removed; distinct recovery,
authorization and accessibility checks remain. Full acceptance timing must be
measured separately after its remaining application regressions are fixed.
The required `bun run check` passed in **3m55s**, including type checks, the
fast lane and both production builds.

The 7 November cleanup inventory expands parameterized cases and includes
optional scenarios: **5,039 cases in 690 files**. This is an inventory, not a
claim that all cases pass or run without extra configuration.

| Area | Cases |
| --- | ---: |
| Portal frontend | 1,785 |
| Extension | 378 |
| Shared logic | 764 |
| Brand package | 4 |
| UI components | 40 |
| Test tooling and package build checks | 5 |
| Portal server, including browser/system fixtures | 2,063 |

Confirmed browser regressions remain failing assertions, rather than skips:

- The compact ready Download action overflows the 384px reader fixture.
- Publication Fix cannot expose a cropped-out Guide correction target.
- Finish-navigation repair selects a Screen but leaves focus on Publish.
- Document and wide-Demo publication image repair misses the current screenshot action.
- Crop Discard, saved Text note nudges and CTA move Escape lose focus to the page body.
- Closing Guide settings with an unapplied destination disables its re-entry action.
- A visually hidden Demo card heading expands the page horizontally at narrow widths.
- Narrow cropped Text note keyboard navigation returns to the viewport and an earlier CTA.

These require application fixes and focused reruns. Passing the fast lane does
not establish that browser acceptance is green.
The narrow Crop keyboard failure currently stops that case before its later
portrait branches, so those branches remain unverified after cleanup.
