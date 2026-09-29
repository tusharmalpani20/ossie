# Document block and section ordering

This is a **design target**, not shipped behavior. A Document Working Draft stores ordered sections and ordered blocks within each section. A Step is a block with a stable ID; its displayed number is derived from its current reading position. Moving a block changes its Draft position and, when moved between sections, its section membership. The block's title, instruction, source URL, annotations, and Project Media Asset reference remain attached to that same ID. An existing Publication remains immutable.

## Author interaction

1. From a block's visible **Reorder** action or the Document outline, open a named ordering panel. Show the current section, its ordered blocks, the selected block, and a visible drop position. The user can drag by a dedicated handle; dragging the screenshot itself never reorders the block. Keep the original item visible or clearly represented while dragging, and announce the destination before drop.
2. Every movable block also has **Move up** and **Move down** actions. At an edge, disable the impossible move and explain the boundary. Keyboard focus stays on the moved block after each move; announce its new position, such as “Open the article, position 2 of 3.” A **Move to section** choice supports moving between existing sections without precision dragging. At narrow widths, use an outline sheet with full-size move buttons and section choice.
3. Cover/introduction, section headers, Steps, tips, alerts, and media blocks remain visibly distinct. A section move moves its contained blocks as a unit. Reordering a block across sections changes only that block's membership; it does not copy the block or its media. The panel shows the destination section and adjacent blocks before committing.
4. On drop or button action, update the local Draft outline and editor preview immediately, recompute Step numbers and Contents links from order, and mark the Draft **Saving…**. Keep a reversible local state until the save resolves. Confirmed success shows **All changes saved** and an audit entry naming the actor, moved block/section, old and new positions, and time. The audit record uses stable IDs internally but readable titles in UI.
5. On definite save failure, retain the attempted local order with **Unsaved changes** and Retry/Revert choices. Do not claim that the server accepted the move. If the response is uncertain, check the authoritative Draft order before another reorder and compare the local proposal. Losing edit permission closes the ordering panel and hides private content rather than keeping a stale draggable list.

## Rules and edge cases

- Reordering changes the Working Draft only. Preview reflects unsaved or saved Draft order with an explicit Draft label; published readers, embeds, exports, and link analytics continue using their immutable Publication until a new Publication is created.
- A block cannot move outside its Document or into a section in another Project. Moves involving a deleted destination or concurrent stale order require a refreshed destination and a clear retry path; never silently place a block somewhere else.
- A one-block section has no within-section move target. A section with no blocks can receive a moved block. The UI never offers a no-op as though it changed the Draft.
- Source URLs, image coordinates, annotations, and Project Media Asset usage references are preserved. Recompute displayed Step numbers and navigation anchors; do not rename Step titles or rewrite captured screenshots to encode order.
- Drag, button, and keyboard paths produce the same persisted order and audit meaning. Use visible focus and a non-color drop indicator. Reduced-motion users receive an immediate position change without animated travel.

**Open before implementation:** simultaneous order edits need a concurrency rule. The planned later locking work must decide whether stale edits merge, reject, or require explicit reconciliation; this design does not silently overwrite another editor's order.
