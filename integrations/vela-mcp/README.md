# Vela local MCP

Local stdio adapter for Vela's authenticated, read-only `/api/v1` foundation. No hosted HTTP MCP server or generation dispatch is included.

Requirements: Node 22+, running loopback Vela API with its explicit feature flag, live mode and a narrowly scoped Vela personal token issued through verified Clerk sign-in. See [architecture and setup](../../docs/integrations/api-mcp-mvp.md) for prerequisites, API contracts and limitations. User-facing guides are in Vela at `/help/mcp`.

Install this package's locked dependencies from `integrations/vela-mcp`:

```sh
npm ci --ignore-scripts
npm test
```

## Setup through Vela

1. Open **API & MCP → MCP setup** (`/integrations?tab=mcp`) on your local Vela instance. Choose Claude Desktop or ChatGPT / Codex.
2. Create a dedicated key with only the needed permissions and an expiry. Keep its once-only reveal open; an existing key's secret cannot be retrieved from the list.
3. Copy or download the generated Claude Desktop JSON or ChatGPT desktop/Codex TOML. Vela fills in the running server's numeric loopback origin, Node executable and adapter path.
4. Merge the Vela entry into the client's existing private configuration, preserving other MCP servers. Keep Vela running on this same computer. Restart or reconnect the client and ask it to list your Vela projects.

The generated configuration **contains the plaintext personal token**. Keep it outside Git and shared folders, restrict local file access, and never paste it into a conversation. Avoid a duplicate `vela` entry; do not replace an entire existing client configuration with this fragment. Vela keeps the reveal in UI memory, not browser storage, and clears it on dismissal, page exit or account change. The saved private client file remains your responsibility.

**Test API access** verifies the key against Vela without generating media. It does not prove the external client is installed or connected. The browser does not install a client or link an assistant account. Manage expiry, last API use and revocation in **API keys** (`/integrations`); last use is API admission bookkeeping, not a live client status.

Supported local client configuration varies by version. See the official [Claude Desktop local MCP guide](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop), [Claude Code MCP guide](https://code.claude.com/docs/en/mcp) and [ChatGPT desktop/Codex MCP guide](https://learn.chatgpt.com/docs/extend/mcp). A remote web connector cannot use this local stdio configuration as an MCP URL.

## CLI alternative

Create a private file outside the repository, for example `~/.config/vela/mcp.env`, containing only `VELA_API_URL` and `VELA_API_TOKEN`. Set owner-only permissions (`chmod 600`). Supply the numeric loopback HTTP origin, for example `http://127.0.0.1:3457`, and the token using a private editor. Never load the frontend's entire `.env`; it contains unrelated server secrets.

Configure a stdio-capable host with command `node` (or its absolute executable path) and arguments:

```text
--env-file=/absolute/private/path/mcp.env
/absolute/path/to/Vela/integrations/vela-mcp/src/index.mjs
```

Node 22+ loads the private file before starting the adapter. Existing environment values override matching env-file values, so remove stale `VELA_API_URL` or `VELA_API_TOKEN` settings if necessary. The adapter accepts only a numeric loopback HTTP origin (`127.0.0.1` or `[::1]`), without paths, credentials, query or fragment; it rejects `localhost`. The default origin is `http://127.0.0.1:3000` if omitted. Never put tokens in command arguments, tool inputs or committed configuration. Launch the node entry point directly so stdout contains only MCP protocol messages.

## Available tools

Tools: `vela_models`, `vela_balance`, `vela_projects`, `vela_project_generators`, `vela_assets`, `vela_generation_quote`. All are bounded and annotated read-only. No file bytes, signed URLs, provider keys, purchases, credential management or stock tools are exposed.

The pinned official SDK negotiates protocol versions through 2025-11-25. Newer 2026-07-28 protocol compatibility and hosted OAuth/Streamable HTTP are future work; no user's actual ChatGPT/Claude account has been connected or tested.
