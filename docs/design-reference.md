# Ossie screen design reference

The [Ossie Doop canvas](http://localhost:4300/c/nfLcJbOMIl) holds the first complete set of product screen designs. It is a **design reference**, not a claim that these screens or behaviors are implemented. Read the canvas guideline **Ossie design reference** before using a frame. Each frame has a state and viewport in its name; many also include an actor/action/state strip. The frames use standalone synthetic scenarios, so project names may differ between lanes.

## Screen map

| Area | Screens and interaction states | Viewports |
| --- | --- | --- |
| Account and organization entry | Sign up, sign in, create organization, accept invitation, unavailable invitation | Desktop and narrow; unavailable state |
| Shared portal | Organization switcher, project list populated/empty, create project, project home populated/empty, loading, load error, access denied | Desktop and narrow |
| Organization administration | Members populated/empty, create and copy invitation link, permission state, revoke confirmation, organization settings, remove member confirmation | Desktop and narrow where applicable |
| Project administration | Members populated/empty, add member, member permission state, project settings, ownership transfer, remove member confirmation | Desktop and narrow where applicable |
| Media library | Populated/empty library, media detail, upload progress and retry | Desktop and narrow |
| Shared links | Populated/empty list and create link flow | Desktop and narrow |
| Documents | Populated/empty library, blank and populated editor, direct image annotation, insertion between cards, edit history, preview, public reader, share proposal, PDF export, loading/error/permission states, delete confirmation | Desktop and narrow where applicable |
| Demos | Populated/empty/loading library, blank and populated editor, direct click-target placement, edit history, preview, public guided reader, share proposal, permission/capture/link errors, delete confirmation | Desktop and narrow where applicable |
| Browser extension | Signed out, project choice, no eligible project, ready, capturing, paused, captured-step review, finish/save, loading, permission and retry errors | 380px popup and 320px narrow popup |

## How to use the designs

1. Start with `docs/product.md`, `docs/architecture.md`, and `docs/design-system.md`; the Doop canvas adds screen composition and interaction examples.
2. Find the populated and empty frames for the area being built. Check its narrow frame and the related loading, error, permission, and destructive states.
3. Build with the shared primitives and semantic tokens in `packages/ui`. Keep colors, radius, shadows, and control variants centralized so later organization themes can replace the first neobrutalist theme.
   Use the lowercase text wordmark `ossie.` consistently across the portal, editor, reader, and extension.
4. Check behavior in a real browser at desktop and narrow widths. The frames are static and do not prove keyboard behavior, data persistence, authorization, or capture behavior.

## Decisions still open

- Sharing frames are **proposals**. Settle the draft-to-published flow and public-link access rules before implementing them.
- Do not infer account profiles, password reset, concurrent edit locking, or email delivery from the designs; those are outside the first build.
- Use synthetic names, screenshots, and URLs in implementation examples and tests.
