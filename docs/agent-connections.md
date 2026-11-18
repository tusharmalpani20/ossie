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

Use **Edit permissions** to reduce access immediately for every credential.
To give existing agents the updated permissions, open **Approve access for
existing credentials** and select the sign-ins or personal tokens you want to
update before saving. They can use the same URL and credentials. Other
credentials retain their existing approval limits. Refresh the agent's tool
list if it has cached the previous permissions.

Temporarily unavailable Projects stay selected unless you remove them. To
approve access for credentials, restore access to those Projects or remove their
selections in **Edit permissions**. Use **Revoke connection** to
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
| Codex CLI | Set `OSSIE_MCP_URL` to your copied URL. Run `codex mcp add ossie-work --url "$OSSIE_MCP_URL"`. Use `codex mcp login ossie-work` to authorize or reconnect. Automatic client registration and the explicit `--oauth-client-registration dcr` option both passed local acceptance. [Codex MCP](https://learn.chatgpt.com/docs/extend/mcp?surface=cli) |
| Cursor | Add a distinct entry to the MCP configuration’s `mcpServers` object with the copied URL as its `url`. [Cursor MCP](https://cursor.com/docs/mcp) |
| Antigravity IDE | In MCP Servers → Manage MCP Servers → View raw config, add a distinct `mcpServers` entry with the copied URL as `serverUrl`. Follow the client’s authentication options. [Antigravity MCP](https://antigravity.google/docs/mcp?tab=ide) |
| VS Code / Copilot | Use **MCP: Add Server** in the Command Palette, choose HTTP, and enter the copied URL. Choose a personal configuration destination. [VS Code MCP](https://code.visualstudio.com/docs/agent-customization/mcp-servers) |
| Other | Choose a remote Streamable HTTP MCP server and configure the copied URL. OAuth uses browser sign-in and S256 PKCE. |

Use different client entry names for different connection URLs. If a client
lists stale tools after an access change, refresh its tool list or reconnect.
Ossie enforces the current approval and permissions even when a client caches
an older tool list.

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
