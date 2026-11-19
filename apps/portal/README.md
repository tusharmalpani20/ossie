# Ossie portal

The portal is the web app for managing Projects, editing Documents and Demos, and sharing published work. The React interface uses Vite for development, shared Ossie controls and themes, and the [Bun server](server/README.md) for data and live draft editing.

## Run and build

Follow the [root setup guide](../../README.md#run-ossie-locally), then run `bun run dev` and open [Ossie on localhost](http://localhost:5173). To start the pieces separately from the repository root, use `bun run dev:server` and `bun run dev:portal` in separate terminals.

The Vite server forwards API requests, authenticated draft WebSockets, extension discovery, and MCP requests to Bun on port 4000. Build the portal to write the files Bun serves to `apps/portal/dist`:

```sh
bun --cwd apps/portal run build
```

Run the frontend tests from the repository root:

```sh
bun run test:fast apps/portal/src
```

For tests that open the built app in a browser, see the [testing guide](../../docs/testing.md#database-and-browser-ownership).

## Find your way around the code

| Area | Entry points |
| --- | --- |
| Account, Organization, and navigation | [App](src/App.tsx), [workspace shell](src/WorkspaceShell.tsx) |
| Projects | [Project collection](src/Projects.tsx), [Project overview](src/ProjectOverview.tsx) |
| Authoring | [Document editor](src/DraftEditor.tsx), [Demo editor](src/DemoDraftEditor.tsx) |
| Sharing and reading | [Share dialog](src/ContentShareDialog.tsx), [public reader](src/PublicLinkReader.tsx) |
| Agent Connections | [Connections screen](src/AgentConnections.tsx), [approval screen](src/McpAuthorizationEntry.tsx) |

Use [`@ossie/ui`](../../packages/ui/) for shared controls and themes and [`@ossie/shared`](../../packages/shared/) for shared types and draft behavior.
