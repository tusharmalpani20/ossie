# Capture review Retake — slice122

Status: implementation underway; complete application goal remains active.

Purpose: implement the specified Retake where supported, using the existing live
capture authority. The author explicitly arms one retake of a selected confirmed
action, returns to the original live capture tab and makes a fresh trusted click.
Capture a separate immutable action through existing immediate upload/receipt
and Audit handling, then stop recording and return to Review. Fresh event source,
viewport and click geometry belong to the candidate; never combine new pixels
with the previous click. Compare original/candidate and require Use retake or
Keep original. Use replaces only that reviewed position and clears old annotations
and selected redaction after an explicit consequence warning; accessibility text
must be reviewed. Both original and candidate remain in the Project Library.

No arbitrary tab capture, broad host permission, persisted tab-number authority,
automatic candidate selection, server action mutation, migration or new upload
protocol. After worker restart, retained pending bytes use exact existing Check;
no renewed recording authority is inferred. An arm without retained pixels can
be cancelled safely; fresh retaking requires the original live binding. Member
editing/capture permission and original frozen Project/destination remain required.

Retain a bounded optional private recovery record: current review title/summary,
ordered selected/excluded actions and selected identity; one pending source/
operation; immutable confirmed candidate associations and explicit choices.
Persist arm intent before recording and PNG before upload; atomically associate
the exact acknowledged action in local protected storage before clearing bytes.
No candidate may appear as an extra selected Step/Screen by default. Retain legacy
record/Finish bytes when the field is absent. Scope replacement, expiry, redaction,
Finish and normal recording must respect pending/conflict fences. Existing Finish
resolves only actual chosen server action IDs; existing insertion/guarded batch
Undo stays unchanged. Retake UI uses shared controls and separate components.

Read-only review confirms no additional accepted/Open Retake security/retention
rule. This supported workflow is an implementation choice within existing capture
authority; installed native recording/permission/restart acceptance is separate.
Actual additive populated/narrow/pending/unsupported Doop references are being
created and inspected before visible UI changes. Preserve old reference frames.

Verification: strict copied bounded storage/legacy compatibility, one-shot/double
event fences, fresh binding and late scope denial, cancellation, unknown upload
exact Check/restart without authority, explicit source choice, position/order and
annotation/redaction reset, both-kind/new/existing real Finish/Audit/media
conservation. Native desktop/narrow review and bun run check are required. Keep
small local commits and unrelated work. Crop rectangle rule remains pending;
work here chooses no Crop policy or completion percentage.
