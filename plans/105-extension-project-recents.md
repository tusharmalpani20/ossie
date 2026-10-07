# Selected-Project side-panel recents

Purpose: close the mounted recent Documents/Demos gap in authoring/extension specs.
The side panel shows the six most recently updated active Content records in the
selected authorized Project, ordered updatedAt descending then ID descending.
Members/Owners/Admins use existing Project read authority. Empty/loading/failure
are distinct; a recents failure leaves capture controls available. Opening a row
opens the current instance portal Draft, never a Publication or arbitrary URL.

No migration, write, new credentials, retention change or capture state mutation.
GET /api/extension/projects/:id/recent-contents accepts no query/body and runs under
existing Bearer-only extension session/CORS dispatch. Existing authenticated
transaction and Project permission locks plus final session check own disclosure.
Projection rows include id,projectId,kind,title,updatedAt,hasPublication and the
appropriate stepCount/screenCount only. No prose, people, Draft bytes, media URLs
or publication/link identifiers. Existing contentSelect supplies counts; existence
of a Publication supplies the indicator, which UI labels Has Publication to avoid
claiming current Draft edits are published. No runtime SQL/denied lifecycle checks.

Shared strict receipt validator returns copied minimal fields, rejects invalid
scope/IDs/kinds/times/counts/order/duplicates and caps six. Protected background
extensionRecentContents accepts action only, derives frozen current scope internally,
checks signed-in selected Organization/Project, uses fixed GET and rechecks current
instance/origin/actor/credential/Project after response. Generic safe errors preserve
status but never server diagnostics. No caller origin/Project/URL accepted.

Mount a shared-control RecentContents component only in sidepanel.html for confirmed
signed-in destination and healthy connection; clear immediately on scope change,
retire late replies and failed reads. UI supports Retry/Refresh and Project View all.
Reuse shared empty illustration/Button and semantic theme tokens; fit320/420 widths.
Matching actual Doop refs inspected by root: xmoVHi0_WK,mLUu-LM9k5,gNMU85RGhl,
792jC9FvYu. Narrow empty/failure and loading variants to inspect before final UI QA.

Verification: meaningful failing-first shared DTO/server-route and real background
harness contract checks, including malformed responses and late authority changes.
No database fixture launch. Fresh synthetic production-component browser checks
populated/empty/loading/error/retry/scope change, keyboard and wide/narrow; clearly
not native-extension/database acceptance. Run bun run check and small local commits.
Preserve unrelated shared test edit and all previous permission restrictions.

## Contract and browser evidence

Shared/server RED stub fails for missing validator/route behavior. GREEN initially
passes5tests62assertions. Real worker RED proves absent action makes no request;
GREEN recents/base/destination29tests87assertions. Root independent review finds
raw SQL microsecond ordering can conflict with transmitted millisecond timestamps;
fix sorts date_trunc milliseconds then descending ID, matching the DTO. Targeted
regression first fails, then shared/server6tests64assertions pass. This is SQL-source
and fake-transaction evidence, not executed PostgreSQL proof.

Root final combined focused run passes35tests151assertions including existing
broker boundaries; /tmp/ossie-recents105-final-focused.log. Required workspace
checks53612/54776 exit0, final log /tmp/ossie-recents105-final-workspace.log, existing
bundle warnings remain. Contract commit7bc121f is local; no push is claimed.

Root also inspects actual narrow empty/failure and both loading Doop screenshots
hAuqaTxmED/7v1yOHxQbI/EGNJVIgQw-/dVSxlsrZht. Reuses shared Button and SVG empty
illustration; no primitive or dependency is added. Recent preview is bounded to six,
while View all opens the portal's full Project collection. Has Publication copy
states existence truthfully rather than claiming current Draft edits were published.

Fresh synthetic fixture imports actual Popup, CaptureControls, RecentContents and
production styles; only read broker/browser APIs are modeled. Build82059 passes.
Populated links contain exact instance/project/kind/Content and safe new-tab attrs;
links are observed, not opened. Actual Retry increments the modeled read and repeats
failure; failure has0rows and both capture Start controls enabled. True-empty receipt
shows empty artwork/copy. Delayed old-Project read then ordinary scope change clears
rows immediately with aria-busy true; after settling both links use newProject05.
No real native capture/extension credential/database integration is claimed.

Final separate fixture hides only synthetic controls for exact420x800/320x844
production Popup geometry. Build88724 passes; root views screenshots
/tmp/ossie-recents105-final-{wide,narrow,empty}.png against inspected Doop. Narrow
long titles wrap and document scrollWidth equals320. Keyboard Tab moves Refresh→
firstrow→secondrow→View all; focused View all bottom765 is above persistent footer779.
Bounded axe38passes/zero violations/one incomplete scroll-overlap contrast category;
no complete accessibility/theme proof. Owned first static/browser close normally;
final fixture tests lost broker reply below before closure.

Actual hung read shows Loading recent items with zero rows and no empty claim,
then the20-second UI deadline returns error/Retry while both capture controls remain
usable. Final browser/static close normally; runner49842 exits0. Independent review
confirms authority/late-scope/UI retirement boundaries; the millisecond ordering
issue was corrected before the final required check. Scoped diff check passes.

Actual PostgreSQL/HTTP follow-on is now verified in
[plan113](113-overview-recents-database-acceptance.md), local `a73bd98`: real Bearer
exchange, cookie-only denial, minimal six-row mixed-kind receipts, publication
truth, millisecond/ID ordering and tenant/member/lifecycle/session denial pass.
Root combined10/231 and required workspace checks pass. Owned schema/media are
removed; main remains071. This supersedes the missing actual query proof above;
installed extension and full App-shell/browser acceptance remain separate.
