# 001 — New project foundation

## Objective

Create the new Ossie repository without inheriting the old application's code or development skills. Establish a runnable Bun server, React portal, browser extension, shared UI, local PostgreSQL connection, and a small set of durable product decisions.

## Acceptance checks

- [x] One Bun workspace and one Git repository at the new location
- [x] React portal and extension build from shared UI components
- [x] Neobrutalism Button, Select, and Attachment installed in `packages/ui`
- [x] Bun server serves the built portal and responds to health/readiness routes
- [x] Separate empty PostgreSQL database with ULID extension enabled
- [x] Credentials stored in ignored `.env.local`
- [x] Typecheck, build, and browser smoke check pass

## Next slice

Implement sign-up, sign-in, initial Organization creation, and manually copied Organization invitation links. Define the relational schema and test Organization isolation before adding Projects or capture.

## Open decisions

Before shared links ship, settle public access behavior and the smallest draft-to-published flow.
