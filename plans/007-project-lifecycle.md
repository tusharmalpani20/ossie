# 007 — Project deletion and restoration

Status: planned; invitation collections verified through `18c9f93`.

## Purpose and boundary

Owner/Organization Admin can review fresh dependencies, type the current Project name, delete, and restore within the accepted 30-day window. Ordinary Members lose all Project access while deleted; lifecycle metadata is management-only. Retain ownership/memberships and identity uniqueness during recovery. No Archive, content editor, media or public-Link feature is introduced by this slice.

## Implementation

- Add deletion timestamp and recovery deadline using a central 30-day default. Active Project reads, collections, operation replay and membership routes exclude deleted Projects. A separate serialized Owner/Admin lifecycle GET exposes current identity/revision/state/deadline and dependency counts; fresh session and membership after lock waits. Deleted collection filter provides authorized searchable/paginated recovery discovery, only Owner/Admin identities, with the existing windowed pattern.
- Delete POST requires current revision, exact current name and dependency review. Recheck counts/revision under Session → Organization → membership → Project locks; reject stale proposals and retain the confirmation. Soft-delete and audit atomically, bump revision. Restore POST checks expected revision and clock after lock waits; never restore at/after deadline. Status GET reconciles lost responses without repeating mutation. Concurrent delete/restore and ownership changes must not bypass authority.
- Current persisted dependencies are Project memberships and Project audit/creation-operation records. Documents, Demos, media and Links do not exist yet, so their counts are truthfully zero with an explicit source comment; future slices must extend counts/access/purge together. Do not fabricate schema or claim public-Link reactivation has been tested. Later Links must derive availability from Project/content deletion while retaining independent revocation/expiry.
- Purge expired Projects in bounded server maintenance transactions, serialized with lifecycle writes; remove current owned memberships, creation operations and Project audit before Project. Keep foreign-key protection so an unhandled future owned/reference table fails safely instead of cascading. Record cleanup failures without credentials, test rollback and deadline races; document the extension requirement before adding media/content tables.
- Client: reuse shared Dialog/Alert/Field/Input/Button/Pagination/VirtualList. Add danger area only for Owner/Admin; counts loading/failure blocks confirmation. Named delete/restore dialogs, pending/unknown/definite rejection/status review, truthful deleted state and deadline. Preserve edits and use existing dirty-navigation guard. Unknown outcomes prevent repeated mutations; authoritative check returns to active/deleted state. Focus/30-second refresh clears private lifecycle data on lost authority. Desktop/narrow/reflow and keyboard focus return.

## References and verification

Read product, accepted decisions, Project settings, authoring/distribution retention and architecture plus shared UI references. Actual Doop screenshots inspected: delete confirm `k5uyLDZhuv` / `VoL_aieFvk`, deleted `E6Ol4lTSeH` / `QM4mcDHJGy`, restore confirm `AyR0GoV8yu` / `CMJkRCB_Em`, delete unknown `f6w9uxR462` / `hZ5xmCgYuG`, restore unknown `VwZt8OIKjQ` / `xcH6P-K2-j`. Inspect pending/rejected/restored variants before corresponding UI. Reference counts are synthetic design examples, never runtime values.

Focused PostgreSQL/HTTP tests: role/tenant denials, stale review/name/revision, immediate active-route blocking, owner retention, deadline and serialized expiry races, audit atomicity, status recovery, restore membership/identity, collection counts/filtering and bounded purge safety. Run `bun run check`; real desktop/narrow browser delete/restore, deliberate response loss, second-account Member restriction and Admin refresh, collection recovery discovery, keyboard and accessibility checks. Record exact evidence and remaining content/Link limitations; push small coherent commits.
