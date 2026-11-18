# Connect an agent to Ossie

Open the account menu in Ossie and choose **Agent Connections**. Create a
connection, name it, choose the Organization and review its Projects and tools.
**All Projects** covers current and future Projects in that Organization as they
become accessible to your Ossie account. **Selected Projects** stays limited to
your explicit choices. Ossie checks your current permissions for every action.

Open the connection. Copy the setup commands or configuration when available,
or open **Setup details** to copy the URL for manual setup. Add Ossie as a remote
Streamable HTTP server. Continue in the browser, sign in to Ossie, and review and
approve the access request. Set up another named connection and client entry
when you want a different permission set.

Save changes in **Edit permissions** to update Projects, tools, and data access
immediately for all active sign-ins and personal tokens on that connection.
They use the same URL and credentials. Future sign-ins and tokens use the saved
settings. Ossie notifies connected clients when their available tool list changes.
Clients that handle the notification refresh automatically. If a client still
shows the previous list, refresh or reconnect its MCP server using the same setup.

Temporarily unavailable Projects stay selected unless you remove them. Access
to those Projects resumes when your Project membership allows it. Use **Revoke connection** to
stop every credential for that connection. **Sign out everywhere** in
**My profile** signs out browsers, the Ossie extension, and agents while retaining
the saved connection settings.

## Client setup

These entries describe the client vendors' remote MCP setup. The
[implementation ledger](../plans/216-ossie-mcp-completion.md) records which
clients were actually exercised with Ossie.

| Client | How to add the copied URL |
| --- | --- |
| Claude | Under Customize → Connectors, add a custom web connector and paste the URL. A Team or Enterprise workspace may require an owner to add it first. [Claude connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) |
| Claude Code | Run `claude mcp add --transport http --scope user ossie-work "$OSSIE_MCP_URL"`, then use `/mcp` to authenticate. Set `OSSIE_MCP_URL` to your copied URL. [Claude Code MCP](https://code.claude.com/docs/en/mcp) |
| Codex CLI | Set `OSSIE_MCP_URL` to your copied URL. Run `codex mcp add ossie-work --url "$OSSIE_MCP_URL"` and approve the sign-in it starts. Use `codex mcp login ossie-work` if setup did not start sign-in or you need to reconnect later. Automatic client registration and the explicit `--oauth-client-registration dcr` option both passed local acceptance. [Codex MCP](https://learn.chatgpt.com/docs/extend/mcp?surface=cli) |
| Cursor | Add a distinct entry to the MCP configuration’s `mcpServers` object with the copied URL as its `url`. [Cursor MCP](https://cursor.com/docs/mcp) |
| Antigravity IDE | In MCP Servers → Manage MCP Servers → View raw config, add a distinct `mcpServers` entry with the copied URL as `serverUrl`. Follow the client’s authentication options. [Antigravity MCP](https://antigravity.google/docs/mcp?tab=ide) |
| VS Code / Copilot | Use **MCP: Add Server** in the Command Palette, choose HTTP, and enter the copied URL. Choose a personal configuration destination. [VS Code MCP](https://code.visualstudio.com/docs/agent-customization/mcp-servers) |
| Other | Choose a remote Streamable HTTP MCP server and configure the copied URL. OAuth uses browser sign-in and S256 PKCE. |

Codex CLI 0.170.0 refreshed the tool list on the next turn when launched with
`codex --enable mcp_tool_list_changed`. The default launch in that version
required refreshing the connection to see the new list in an open thread.

Use different client entry names for different connection URLs. If a client
lists stale tools after an access change, refresh its tool list.
Ossie enforces the current approval and permissions even when a client caches
an older tool list.

### Building a Demo from screenshots

For an existing connection, select **Upload screenshot** under **Choose tools**
and **Screenshot uploads** under **Data access** in **Edit permissions**. The
connection also needs **Create draft** and **Draft changes** to build a Demo.

1. Call `upload_screenshot` with the Project ID, a new operation UUID, a
   filename, the MIME type, and the file bytes in `data_base64`. Send standard
   padded base64. PNG, JPEG and WebP screenshots are supported, up to 700 KiB
   decoded, 24 megapixels, and the deployment's upload limit. Ossie saves the
   screenshot in the private Project Media Library and deduplicates identical
   bytes within the Project.
2. Pass the response's `result.image` as a screenshot Screen's `image` in
   `create_draft`. Use the same Project and connection. Supply useful
   `alt_text`, one or more Guides for navigation, and a reachable Finish action.
3. Include `highlights` and `text_callouts` on the screenshot Screen. Each takes
   a title and a `rect` with `x`, `y`, `width`, and `height` as fractions of the
   original screenshot, measured from the top left. Use `tooltip` for a
   Highlight's screen-reader description and Markdown `body` for a Text note.
   To add either after creation, fetch the screenshot Screen's current edit
   guard, then call `update_demo_screen` with `add_highlight` or
   `add_text_callout`. Refetch the guard after each write.
4. Run `validate_publication`, then `publish_content` with the exact saved
   Draft source when you want an immutable copy.

Upload receipts use the same 30-day recovery window as other MCP operations.
Once a screenshot is attached, its Draft and Publication references retain it
as ordinary Project media.

### Creating Projects from an agent

To let an agent create Projects in the connection’s Organization, use
**Edit permissions**. Select **All projects**, enable **Create project** under
**Choose tools**, and enable **Project creation** under **Data access**. Save to
apply the change to active sign-ins and tokens.

Project creation is off by default. It uses the same Organization membership
rules as portal Project creation. The connection can use its existing tools
with the new Project once it has access to it.

### Personal access tokens

In your connection, open **Agent sign-ins → Personal access tokens** and create
a token if your client supports custom authorization headers. Supply it as the value of
`Authorization: Bearer <token>` using the client's private credential storage.
Keep it out of shared configuration, chat, URLs and shell history. Ossie shows
the secret once. If it is lost, revoke that token and create another.
Tokens expire after 7, 30 or 90 days. A replacement invalidates the old token
when the new token is created.

### Private citations and files

Citations open the exact source in your Ossie browser session and require
current Project access. A changed Draft gives you a separate option to open
the current saved version. Private exports expire after 24 hours. If a client
cannot read MCP resources, use the authenticated browser download included
in the export result.

## Self-hosted setup

Set a canonical HTTPS `PUBLIC_BASE_URL`, configure the existing Ossie
database and private media storage, and set a stable `MCP_OAUTH_SECRET`.
Use a randomly generated secret of at least 32 bytes. Set `MCP_EXPORT_ROOT`
to an absolute private directory separate from Project media. The server-wide
export quota defaults to 2 GiB. Override it with `MCP_EXPORT_STORAGE_BYTES`.
PDF requires Chromium running with its OS sandbox. See the
[environment example](../.env.example) and [MCP package notes](../packages/mcp/README.md).

Start the existing Bun server. It applies MCP migrations after the portal
schema, serves OAuth and MCP on the same instance, and prunes expired
receipts and artifacts. Back up the PostgreSQL state and configuration
alongside the existing application, and protect the secret separately with
your normal deployment credentials. Keep the HTTPS proxy's original
`Host` header, methods and streaming responses. Client-metadata discovery
requires public HTTPS and a valid certificate. A cloud-hosted client also
needs network access to your Ossie instance. An instance on a private network
is reachable only to clients with access to that network.

### Reviewing and editing complete Drafts

Use `search` with a Project and `source` to browse, then `fetch` with a content
ID, `version: "current_draft"`, and `layout: true` to inspect the saved structure.
Layout reads include overlay placement and individually paginated Document marks.
Use a node's `edit_guard.write_args` or `screenshot_write_args` for the next edit.
`get_content_image` with `view: "playback"` returns a bounded Demo layout preview
and a private reader link for checking exact playback. Animated images return
their first frame in the still preview.

`list_project_media` returns scoped image references. `edit_draft_structure`
handles Draft details and child ordering. `edit_draft_screenshot` handles image
changes, crops, and Document marks. Review a consequential crop or removal
before applying its exact affected IDs. Reusing a saved Document screenshot
preserves its crop and marks. Choose an unmarked source when attaching a
Document screenshot to a Demo. True redaction is opt-in and available
for Document Steps. Use the same operation ID when reviewing and applying
redaction. Earlier versions retain the images they already referenced.

For larger images, call `upload_screenshot` with `transfer: "binary"` to get a
same-origin PUT URL and byte limit. Send the image with the same connection
Bearer authorization and returned MIME type. The binary limit is 8 MiB or the
deployment's smaller limit. Recover a committed receipt with
`get_operation_status` and its operation ID. While a binary upload is in
progress, that same credential can check for `running`.
