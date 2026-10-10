# Remove redundant workspace context

Remove the repeated Organization name/role row from the shared workspace
content. The header Organization switcher, account menu and profile retain the
active Organization and role context. Remove its unused CSS and editor/preview
hiding rules.

Remove Back to Projects from the normal Project overview. The existing sidebar
Projects destination remains available, including through the mobile drawer.
Keep the dedicated recovery action in unavailable-Project states. Project
resources and the current Organization sidebar remain unchanged pending the
user's separate Project navigation decision.

Verification: `bun run check`, `git diff --check`, and desktop/narrow browser
inspection of Organization and Project overviews, including the existing
Projects navigation route. This copy/layout cleanup adds no mirror tests.
