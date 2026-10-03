# Guide bubble placement and pointer — slice062

Status: planned and implementation in progress after verified checkpoint `a726b4b`. The complete application goal remains active.

## Scope and model

Project editors can choose Automatic, Above, Right, Below or Left placement and show/hide the pointer for an existing visible point Guide. The title/body bubble is attached to the same normalized target, wraps within the stage and uses Organization semantic tokens. The selected target remains visible for editing even with the pointer hidden. Placement chooses the preferred side; stage bounds may require an explicitly explained alternate side for legibility. This slice adds no rectangle, color picker, per-Demo theme, timed trigger, new Overlay type or playback route.

Default appearance is Automatic with pointer visible. Existing Guide canonical JSON, immutable source snapshots/digests and stored history remain byte-compatible: optional canonical `appearance` is absent when defaults apply. Nondefault appearance is `{placement: auto|top|right|bottom|left, pointerVisible: boolean}` appended to the Guide payload. Storage uses only optional `bubblePlacement` and `pointerVisible` scalars on the existing retained Guide map; no room-load preparation, new container or database table/migration. Missing scalar keys mean defaults. Validation covers every retained Guide and rejects unknown values, unexpected keys, hidden edits and unrelated structural writes.

## Persistence and collaboration

Native appearance Apply changes only fields that differ from the reviewed values, in one bounded actor Undo group. Copy generation, Guide map identity, effective values and scalar Item IDs (including absent/tombstoned keys) before local editing. Compare only touched fields at Apply; preserve peer changes to untouched fields, and require explicit review for overlapping effects. Whole-Guide/Screen/Chapter semantic source guards include appearance payload and fixed-key scalar ownership, even after set/delete round trips back to defaults. Destination-only history remains independent. Existing atomic Draft/projection/revision, History/Audit and hidden-inclusive media claims persist through collaboration; add a bounded Guide-appearance count only when nonzero so old audit summaries remain unchanged. No file read or new asset is needed.

Actor history preflight permits only active validated scalar appearance changes while freezing Guide identity, lifecycle, destination/point containers, order and hidden payload/ownership. Creation and deletion sources keep their existing orientation and exact snapshots; unchanged legacy/default Guide digests must remain exact. The selected Guide stays selected after appearance Apply/Undo/Redo. Offline local proposals remain explicit, with no success claim until normal durable autosave acknowledgement. Generation and access loss use existing private clearing boundaries.

## UI and design

Inspect actual selected-hotspot baseline `w-6mmqzx3Q` / `RCUXPbjq_w` and prepare current-scope populated, empty-body, stale and offline desktop/narrow references before UI work. Reuse shared Select, Checkbox, Button and narrow sheet anatomy. Saved values and unsaved preview are distinct. Apply appearance and Discard proposal are reachable by keyboard; stale overlap offers Review current appearance. Bubble placement and pointer must have a visible effect; screenshots are immutable. Current editor stage is a private authoring preview, not Draft playback or publication.

## Sequence and verification

1. Review shared/server native boundaries, immutable lifecycle snapshots and actor preflight; freeze the model decision above and matching design references.
2. Add optional model/getter/editor and strict validation with focused failing legacy-byte, nondefault appearance, malformed/hidden and native-identity tests.
3. Extend native boundaries, truthful audit counts and full-unit causality; prove equal-value/tombstoned appearance round trips fence older source inverses while point/destination/prose compose.
4. Add copied-input per-field native appearance actions, facade and actor-history coverage. Root integrates shared-control inspector and bounded stage bubbles after personally inspecting final Doop renders.
5. Run affected shared/server/client gates and `bun run check`; verify actual desktop/narrow keyboard controls, bubble bounds/edge fallback, empty/multiline body, peer overlap/independence, offline recovery, access loss and mixed creation/deletion/native history.
6. Pin an actual untouched revision196 encoded/native/history/receipt/media baseline before new QA mutations. Declare independent actions/values before executing; verify final atomic history, retained containers/snapshots and original files with enforced read-only proof. Document observed deviations and limitations, make small commits and push a coherent main checkpoint.

## Acceptance

Pending. Design references and intended behavior do not prove shipped behavior.
