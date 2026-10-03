# Accepted authoring clarification — 2026-10-03

Status: accepted design target, not a shipped-behavior claim.

The user explicitly chose: **Delete the Section and its blocks, retaining them for Undo/history.** This resolves the previously unspecified populated Document Section deletion behavior for the next authoring slice. Ordinary Section deletion removes the selected Section and its ordered contained blocks from the Working Draft; it does not reparent them. Retain the Section and complete contained payloads for guarded actor Undo/Redo and retained history, without changing Project Media Asset protection or immutable Publications.

This decision does not authorize deleting original media, changing retention or permissions, or deleting the last active Section. The current validated Document invariant requires at least one active Section; the next slice preserves it and explains the boundary in the UI.

Implementation and desktop/narrow acceptance remain required. See [authoring specification](authoring-spec.md) and the forthcoming Section deletion plan for the delivered subset and verification evidence.
