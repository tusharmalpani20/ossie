# Project Settings flow

Status: product-design contract for the new Ossie application. Screens are proposals, not evidence that the behavior is shipped. The accepted role and ownership boundaries come from [product-spec.md](product-spec.md) and [membership-flow.md](membership-flow.md).

## Entry, scope, and authority

Project Settings is always scoped to one Project in one Organization. The header and breadcrumb identify both before editing. A Project Owner or Organization Admin can change the Project name and description and initiate ownership transfer. A Project Member can view the Project's current identity and Owner but has no mutation controls. An Organization Member without access to the Project, or a user whose membership is revoked while viewing, sees a generic restricted state. That state must not reveal the Project name, Owner, content counts, media, or Shared Links.

The server rechecks Organization and Project authority on every read and mutation. A stale open screen does not grant access. A rejected mutation leaves persisted values unchanged and does not show a success toast.

## Identity form

| Element | Initial and changed state | Validation and recovery |
| --- | --- | --- |
| Project name | Required text field, prefilled with the persisted name. Preserve typed but unsaved text while editing. | Trim surrounding whitespace before validation. Blank after trimming is invalid. Show an inline error tied to the field, a concise form summary, and focus the first invalid field on submit. Do not quietly revert the typed value. Server-side uniqueness, length, and character rules remain open; display any server rejection next to this field without inventing a fixed limit. |
| Description | Optional multiline field, prefilled with persisted text; empty is allowed. | Preserve line breaks while editing. Show a field error if a future server rule rejects the value. Do not claim a fixed length limit until agreed. |
| Save changes | Enabled only when the form differs from the persisted values and the actor has authority. Label stays explicit. | On submit, show a pending state and prevent duplicate saves. On confirmed success, update the heading, breadcrumb, Project switcher, and any visible Project list entry; show a short confirmation. On definite rejection, retain edits and show the reason. On timeout or lost response, mark the outcome unconfirmed and refresh the authoritative Project before another save or a success claim. |
| Cancel/reset | Revert unsaved form changes to the last confirmed values. | Leaving with unsaved changes shows a discard confirmation; staying retains edits. A concurrent change should be surfaced before overwriting it. Exact conflict policy remains an implementation decision. |

Project rename changes the displayed identity of the same Project. It must not create a new Project, move its assets, change its Organization, transfer ownership, or silently republish Documents or Demos. Public URL stability and how a name appears in existing Publications remain open distribution details.

## Ownership

Show the current Owner's name and role separately from the identity form. The **Transfer ownership** action opens a separate chooser and confirmation. Search only active members of this Organization who are eligible to own the Project; reject the current Owner, duplicate selection, removed member, and cross-Organization candidates. The confirmation names the Project, current Owner, new Owner, and the management access that changes. Recheck membership and actor authority on submit. While pending, disable repeat submission. On confirmed success, update the Owner card and Project Members list together. On definite failure, retain the chosen candidate and explain the rejection. On an uncertain response, refresh before claiming transfer or retrying. The Project always retains exactly one Owner.

An Organization Admin may transfer ownership without direct Project membership. The previous Owner's direct Project membership after transfer is **open**; current screen proposals retain that person as Project Member, but implementation cannot rely on that result until the permission decision is made. Existing Drafts, Media Assets, Publications, and Shared Links remain Project-owned and are not republished by an ownership change.

## Archive and delete proposals

Project Owners and Organization Admins are the only roles permitted to start these flows. The settings view may show a distinct danger area, but archive and irreversible deletion must not be represented as a working one-click operation while retention is open. A design proposal for either confirmation must enumerate affected Documents, Demos, Media Assets, active Shared Links, and Project Members using fresh server counts, name the Project, describe viewer and editor impact, and offer Cancel. If the counts cannot load, confirmation is unavailable until refreshed. A typed-name confirmation is appropriate for irreversible deletion if deletion is eventually approved.

**Open before implementation:** whether archive is reversible, whether it blocks new edits/capture/public access, whether links remain active or become unavailable, what restoration entails, whether deletion is soft-first, retention/cleanup duration, what happens to analytics and audit history, and which media references prevent cleanup. Do not infer these from a visual confirmation. Until agreed, the UI should route users to policy information or mark the destructive action unavailable, rather than promising an outcome.

## Screen and interaction states

- Owner/Admin: populated details, unchanged and dirty form, saving, saved, inline validation, definite save error, uncertain save result, concurrent edit conflict, and ownership transfer chooser/confirmation/pending/success/error.
- Member: read-only identity and Owner with a clear role explanation; no Save, transfer, archive, or delete action.
- Access removed: generic restricted state with safe Organization/Project recovery and no private Project data.
- Loading: preserve only already authorized context; use skeletons for unresolved fields and Owner, never fabricated values.
- Request failure: avoid showing stale fields as current; explain what is unavailable and offer Retry/Project overview.
- Archive/delete proposal: dependency review and a separate confirmation only after the policy decisions above are resolved. A static Doop frame must not be treated as authorization to implement deletion.

At desktop width, identity and ownership can sit beside each other if labels, error text, and actions remain readable. At 390px, stack them in reading order; the save action must stay reachable without covering field errors. Use shared input, textarea, button, alert, dialog, and validation components from [component-atlas.md](component-atlas.md). Honor keyboard focus order, visible focus, status announcements, and reduced-motion preference. Browser verification is required for actual save behavior; Doop frames show composition only.
