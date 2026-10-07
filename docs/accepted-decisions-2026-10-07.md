# Accepted capture insertion clarification — 2026-10-07

Status: accepted design targets; implementation and integration remain required.

The user explicitly chose both recommended capture insertion behaviors:

- An inserted Demo batch continues from its last new Guide to the following
  existing Screen. Use Finish only when inserted at the end of the Demo.
- The inserting author gets one guarded Undo action for the complete batch in
  the active editor. Preserve peer changes using the same structural guards as
  other authoring actions. Durable Audit/history remains separate from local Undo.

These choices do not rewrite existing Guides, move a stale destination, weaken
authorization, change immutable Publications or erase original captured media.
Insertion remains all-or-nothing. See [plan088](../plans/088-existing-draft-capture.md).
