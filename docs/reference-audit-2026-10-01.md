# Product reference audit — 2026-10-01

This is an audit of **design targets**, not evidence that application features have shipped. The new application remains a scaffold.

## Scope and method

- Compared all 56 IDs in `/home/tm/Downloads/ossie-my-decisions.json` with the 56 decision rows in [decision-traceability.md](decision-traceability.md), the accepted decision records, and later user clarifications. Every questionnaire ID has a trace row.
- Opened the live HTML of 683 implementation-reference frames on Doop canvas `nfLcJbOMIl`. All referenced IDs resolved; titles and viewports were compared with the live canvas metadata. The canvas also contains historical and future-concept frames, which are not implementation targets. Representative desktop, narrow, empty, loading, error, deletion, restore, extension, and analytics renders were screenshot reviewed after corrections.
- Compared the entry map in [start-here.md](start-here.md), the frame index, specifications, and exclusion list. Static frames cannot verify authorization, tenant isolation, virtualization, collaboration, analytics event rules, or capture persistence; each still needs runtime tests during implementation.

## Corrections made

1. **Deletion:** Project, Document, and Demo deletion pauses affected public Links and embeds. Confirmed restoration within 30 days resumes previously active, unexpired Links; revoked or expired Links stay unavailable. This supersedes the older new-Link-on-restore wording. Project deletion and restore frame states now describe this distinction, including unknown outcomes.
2. **Analytics:** Current reference frames use per-Link Views, Step/Screen progress, and Completion. Stale unique-session, median-time, dwell, CTA, and summary-export controls were removed from current states. The screen-time/CTA drill remains a separately labeled future concept, not a current implementation frame.
3. **Extension and exports:** No-eligible-Project popups state that changing instance requires sign-out. Document export choosers state that Demo video export is deferred.
4. **Handoff:** The Start here map now states initial exclusions per feature. Reader initial mode, annotation toolbar, Link internal-name validation, malformed Demo state table, and obsolete preparation-status wording were aligned with accepted decisions.

## Goal 2 handoff

The saved Codex project named **Ossie** points to `/home/tm/Desktop/software/ossie` and is a Git repository. Select that project for the fresh implementation task; its managed worktree can have a separate checkout path. The archived repository is not the project source. Begin with [start-here.md](start-here.md), then the owning specification and actual Doop frames for one feature slice. Verify behavior in the running application before marking it shipped.

### Remaining design blocker

The canvas has a complete Project Delete/Restore family and a Demo **Screen** deletion confirmation, but no dedicated Document or Demo **content** Delete/Restore frames. Draft-history Restore frames are a different operation. Before implementing content deletion, add desktop and narrow references for its named confirmation, pending/unknown/failed outcomes, deleted/recoverable state, restore confirmation/outcomes, and public Link pause/reactivation. The written rule is settled in the accepted decisions; the missing UI state family must not be invented from the Project or Draft-history screens. Foundational Goal 2 slices can start while this bounded design gap is completed.
