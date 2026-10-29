# Access-control observations

Expected permissions are from `docs/product-spec.md`; observations below do not prove other boundaries. Sessions must be independently identified immediately before each check.

| Actor | Resource / action | Expected | Observed | Evidence and limitations |
|---|---|---|---|---|
| Reviewer B: Beta-only Organization Admin, session identity checked before test | A's synthetic Alpha Project One, private UI and details GET | Deny without leaking Project metadata | Generic unavailable UI; reviewer reports GET 404 with generic error | E-011 and E-214; sanitized request/outcome record. Only one Project read, not other reads or writes. |

| Coordinator C: Alpha Member excluded from Project One; Gamma Admin | Alpha Project UI and details GET | Deny without disclosing Project metadata | Generic unavailable screen and 404 generic response | E-014, E-015. Identity and both roles checked immediately beforehand; other reads/writes remain untested. |
| C: Alpha Member | Create and own its own Alpha Project | Allowed | Created via UI; roster after reload lists C as Project Owner | E-016. Other owner management actions untested. |
| C: Alpha Member excluded from A's disposable Boundary Project | POST Project settings with unchanged name, synthetic proposed description and baseline revision | Deny and preserve state | Generic 404; A's owner GET shows original name, description and revision 1 | E-015, E-025, E-026. Only this operation and checked fields; no inference about other writes. |
| A: sole Admin of disposable Guard Organization | Demote self to Member | Reject and retain at least one Admin | 409 with explanation; subsequent owner GET still one Admin and A Admin | E-029. Self-demotion only, not removal/concurrency. |
| C: Alpha Member and Owner of C Project | Save Project description | Allow | Changed description persists after reload | E-027. Other Owner management operations remain untested. |
| C: B Project direct Member | Project analytics UI | Allow | Populated analytics rendered | E-071; synthetic traffic from multiple tests, no assertion that aggregate is a controlled single visit. Direct request/filter boundaries remain untested. |
| D: Alpha Member and direct Boundary Member, separate session | Organization members/invitations collection GET | Deny management to non-Admin | Both returned 403; no collection data returned | `desktop/member-org-admin-read-outcome.md`; base reads only. |
| D: Alpha Member | Attempt self-promotion to Admin | Deny and preserve roles | 403; A's owner-side detail still showed D Member and one Admin | `desktop/member-role-write-outcome.md`; one attempted write. |
| D: existing Alpha Member | Accept fresh Alpha Admin invitation | Existing membership role remains unchanged | Review explained existing role; D remained Member and A roster retained one Admin | `desktop/invitation-existing-role-outcome.md`, E-124; one existing-member case. |
| D: direct Project Member | Share a published Document | Inspect allowed Link actions; management restricted | Read-only explanation and disabled creation/management; A reports mutation denial | E-125 and `desktop/member-document-outcome.md`; one Document and Link. |
| Anonymous reader and D Project Member | Active synthetic Link and Project while Boundary deleted/restored | Deny while deleted; restore access for active Link and retained membership | Link generic unavailable and D Project GET 404 during deletion; after restore Link rendered and D GET 200 Member | `desktop/project-active-link-lifecycle.md`; one active unexpired Link, not revoked/expired or embed. |
| Anonymous reader | New Publication with synthetic redacted PNG | Render the new derivative; preserve earlier immutable Publication | Central sample of 230,400 pixels opaque black; earlier Publication visibly retained original image | `reviewer-b/redaction-pixel-result.md`; one still PNG; no original destruction, full edge, animation or export guarantee. |
| A: sole Admin of disposable Guard Organization | Remove self as last Admin | Reject and retain an Admin | UI review disabled removal; supported mutation returned 409; roster and GET retained A as sole active Admin | `desktop/guard-last-admin-removal-review.png`, `desktop/guard-sole-admin-after-removal.png`; one self-removal case, not concurrent removal. |

These are bounded observations, not a complete authorization matrix. Additional protected search/counts, media, downloads, export delivery, collaboration, unauthorized writes, revocation, expiry and public/embed comparisons remain unverified; use separate identified sessions and verify owner state when continuing.

Resumed excluded-Member read checks: C's identified Alpha Member session received error-only 404 responses for the Boundary Document detail/history/Links/analytics and Project search/count, Media list, Shared Links and analytics. Equivalent valid query shapes succeeded against C-owned Gamma; A's Owner session confirmed Boundary and D's Document exist and are active. E-311 records exact scope and initial invalid-query correction. These eight reads add bounded evidence; other derivatives, collaboration, writes, other roles and filters remain unverified.

A uploaded a synthetic Boundary PNG and confirmed Owner 200 on its original, thumbnail and original download route. Excluded Alpha Member C received 404 JSON from each same route. E-352 records this same-asset comparison; other derivatives, exports and access states remain untested.

For the same Boundary Document, excluded C received 404 on export review and a valid HTML preparation request; A Owner received 200 and C's equivalent owned Document returned 200. Response bodies were canceled. E-355 limits this to one Publication and format, without a native-download or revocation claim.

A separate anonymous session received 401 on the synthetic private Project, Document, history, export review/preparation and three media binary routes; a direct private Document URL rendered signup without its title/body. Owner controls for those fixtures succeeded. E-362/E-363; scope is one private fixture and not a global cache or endpoint guarantee.


After a separate identified D Member session prepared one HTML export while directly authorized, A removed D's direct Boundary membership. The Project became unavailable and the export panel disappeared before a Download click; no delivery attempt occurred. A restored D's direct membership and verified access in a fresh D session. This observation does not establish server-side denial of a prepared file after revocation. See DESK-E210–214 and `desktop/export-revocation-outcome.md`.


A temporary synthetic account joined Gamma, was promoted to Admin and returned to Member, was added to and removed from empty Page 101, and then removed from Gamma. C's owner/admin reads and the account's separate session confirmed C remains sole Gamma Admin and Page 101 Owner while the account retains Admin membership in its two own Organizations (E-438). The simulated response-loss operations check UI reconciliation for those two successful changes only; no transfer, lost removal response, race or broader authorization guarantee follows.

A second prepared-export revocation follow-up again removed the Download UI before a click. Separately, D's direct export-review GET returned 404 while excluded and 200 after A restored D's membership (DESK-E224–DESK-E225). Because the GET was not a Download action, delivery after revocation remains NOT TESTED.

In two controlled switches from populated Gamma to empty Switch 1, the captured destination loading state showed no Gamma Project rows; the destination empty state appeared after the held Project response was released (E-492–E-496). This checks one UI transition with an actor authorized in both Organizations; it is not proof of a complete tenant-isolation or rapid-switch race boundary.

A verified one anonymous Media metadata write against the existing synthetic Boundary asset: a valid same-value POST returned 401 and the Owner's subsequent asset read still showed its original fields and revision. The same proposal succeeded as Owner, preserving visible title/alt text while advancing the asset revision from 1 to 2 and the Project revision from 29 to 30 (DESK-E243–DESK-E244). Project revision was not read between the two requests, and an audit event is a source-based expectation rather than an independently observed history record. Signed-in excluded members and other write paths remain untested.
