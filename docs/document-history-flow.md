# Document history, inspection, and restore

This is a **design target**, not shipped behavior. The editor's **History** action opens a Project-authorized view of immutable Audit Events for one Document. An Audit Event records a persisted Working Draft change with actor, time, operation, target, and concise before/after summary. Rapid autosaves may be grouped as one truthful persisted operation. A historical state must be reconstructable for the supported retention period; the UI never presents an unsaved local edit as an Audit Event.

## History list and detail

- Show newest changes first, with readable actor, absolute time (and timezone on detail), target type/title, operation, and summary. Examples: Step instruction edited, block moved, annotation changed, Project Media Asset reference changed, Document created from capture, or past Draft state restored. Preserve the event's stable ID internally without making it the primary UI label.
- Search the authorized history and filter by change type and actor. Use server-backed pagination with a deterministic tie-breaker and a virtualized result viewport for long lists. Show total/range when known; do not invent an exact total when unavailable. Keep search/filter/page in view state. Distinguish loading, no events, no matches, request failure, and permission loss.
- Selecting an event opens a read-only detail. Show the event's actor/time, old and new values in a readable diff, and a **Preview Draft at this point** action. The preview is labeled historical, has no editor controls or public analytics, and uses the stored/reconstructable content and protected media references as they existed then. An unavailable historical asset is a named blocker, not a broken image or silent substitution.
- The latest Working Draft and each immutable Publication are identified separately. A historical preview cannot be mistaken for the current Draft or a published reader. Existing Shared Links keep serving their referenced Publication.

## Restore path

1. An authorized editor selects a historical Draft point and chooses **Restore to Working Draft**. This restores the whole Document Draft state at that point, including metadata, sections, block order/content, annotations, and media references. It does not delete intervening Audit Events, mutate an original Project Media Asset, or change any Publication.
2. Before confirmation, compare the selected historical point with the current Draft. Name the Document, selected event time/actor, number and kind of affected changes, and consequence for unsaved local edits. If the current Draft has unsaved changes, offer Save/Discard/Cancel before proceeding; do not overwrite them silently. Missing protected media, lost edit permission, or stale history prevents confirmation with a specific resolution path.
3. Confirming creates a new Draft state and a new Audit Event naming the restoration source and actor. Show a pending state that blocks repeat submission. On confirmed success, return to the editor with the restored content and a clear saved status; offer View history. On definite failure, retain the current Draft and selection with Retry. On unknown outcome, fetch authoritative Draft/history state before another restore.

## Safety and access

- History is Project-private. A viewer of a public link or embed never receives history, drafts, original capture URLs, or actor identities from this flow. Losing Project access removes historical content from view and routes to an available Project without leaking its name or events.
- A historical asset remains protected while a restorable Draft state or Publication references it. Restore must reattach valid Project Media Asset references; it must not copy an old screenshot into mutable media or cross Project boundaries.
- Keyboard and screen-reader users can select an event, navigate before/after sections, enter/leave preview, and reach confirmation actions. Diff meaning uses text labels, not color alone. At narrow widths, the list, detail, and confirmation each occupy a readable sheet or page rather than squeezing columns.

**Open before implementation:** exact Audit Event and restorable-state retention, permission to restore for Project Members versus Owners/Admins, and concurrency behavior if another editor changes the Draft between comparison and confirmation. The UI should withhold restore when policy or authoritative state cannot establish a safe result.
