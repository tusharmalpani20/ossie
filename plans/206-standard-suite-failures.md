# Standard suite failure investigation

The user requested investigation and repair of the eleven failures in the timed
standard suite (4,470 pass, 134 skip, eleven fail; 639 seconds). The TDD skill
guides focused reproduction and preservation of meaningful contract checks.
Unrelated capture-destination-choice test edits remain outside these changes.

The failures fall into three groups:

- Historical expectations: editable Step source URLs, zero-media Demo cards,
  a distinct cover in publication media counts, supported emoji icons, and
  supported crops. Tests must accept those shipped contracts while retaining
  rejection of raw guarded edits, excess/negative counts, malformed metadata,
  invalid geometry and missing Guide repair issues.
- Test fixture isolation: collaboration lease queries must select only their
  database, not another running application's lease. Ordinary CTA tests need
  unique private temporary roots and bounded deadlines without overriding the
  explicit acceptance harness settings. The CTA lifecycle fixture also needs
  the migration providing the watermark table used by current commits.
- Restore presentation: missing-original Screen labels must follow retained
  Chapter/Screen order, rather than random generated record IDs. The regression
  fixture deliberately makes those orders differ.

## Verification

The original failures were reproduced at their focused boundaries. The Restore
fixture deliberately reverses retained Screen order relative to record IDs;
running it against the pre-fix implementation fails for Screen 2 before Screen 1.
The fix preserves media deduplication, every retained geometry check and blocked
Restore behavior. Invalid covers/counts/emoji/crops and omitted repair issues
remain rejected; supported payloads have explicit acceptance assertions.

Final combined run: all twelve affected/related files, **87 passed, zero failed,
1,441 assertions in 27.14 seconds**. The client group also passed nine related
files (96 tests/844 assertions). `bun run check` and `git diff --check` pass;
the existing build chunk-size advisory remains. TypeScript issues in newly added
assertions were corrected before this final run.

The full 4,615-case suite was not repeated: final verification targeted all
eleven original failures and their related boundaries. No broad browser/native
extension/deployment acceptance is inferred. Ordinary CTA fixtures retire their
owned temporary roots/schemas; the lifecycle schema test intentionally retains
its synthetic evidence under its existing policy. The user-owned port-4000
server remains running (health HTTP 200); no user Organization/media changes,
database permission grants, or production migrations were performed.
