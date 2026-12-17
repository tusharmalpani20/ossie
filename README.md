# Ossie

Ossie turns browser workflows into step-by-step **Documents** and interactive **Demos**. Use it to onboard a teammate, show customers how a feature works, or hand over a recurring task.

![An Ossie Demo guides viewers through setting up a Project](docs/readme/demo.webp)

## How it works

1. **Capture a workflow.** In the Ossie browser extension, choose a Project and pick Document or Demo. Record the workflow and review the screenshots and steps. You can also start a draft from scratch in Ossie.
2. **Edit together.** Add instructions, crop or mark up screenshots, and preview the result. Teammates can work on the same draft.
3. **Share your work.** Publish a version of your guide, then send a public link or embed it on a page. You can set an expiry date when creating a link and revoke the link whenever you need to. See how far viewers get.

## Documents and Demos

**Documents** are written guides with numbered steps and screenshots. Share them online or download them as PDF, HTML, or Markdown. PDF export needs [Chromium on the server](docs/self-hosting-spec.md#implemented-document-export-runtime).

**Demos** let viewers click through screenshots. Add on-screen instructions, highlights, and buttons to guide them along one path or give them a choice of where to go next.

![The first step of an Ossie Document, with the Create Project button outlined](docs/readme/document.webp)

## Run Ossie locally

You'll need Bun 1.4 or newer and PostgreSQL with the `pgx_ulid` extension installed and enabled as `ulid`.

1. Run `bun install --frozen-lockfile`.
2. Copy `.env.example` to `.env.local`. Set `DATABASE_URL` for your Ossie database and `PUBLIC_BASE_URL=http://localhost:5173`.
3. Run `bun run dev` and open [Ossie on localhost](http://localhost:5173). Create an account, then set up an Organization and a Project.

To capture a workflow, [install and connect Ossie Capture in Chromium](apps/extension/README.md#install-in-chromium).

## Connect an AI assistant

Connect a compatible AI assistant to find guides or help create and edit them. You choose which Projects and actions it can access. [Set up Agent Connections](docs/agent-connections.md).

## License

Ossie is available under the [MIT License](LICENSE). You can self-host it, modify it privately, and use it commercially. Third-party components retain their own licenses.
