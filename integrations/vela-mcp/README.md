# Vela local MCP

Local stdio adapter for Vela's authenticated, read-only `/api/v1` foundation. No hosted HTTP MCP server or generation dispatch is included.

Requirements: Node 22+, running loopback Vela API with its explicit feature flag, and a narrowly scoped Vela personal token issued through the verified Clerk management flow. See [architecture and setup](../../docs/integrations/api-mcp-mvp.md) for prerequisites, API contracts and limitations.

```sh
npm ci --ignore-scripts
npm test
```

Configure a stdio-capable host to run `node /absolute/path/to/src/index.mjs`. Inject `VELA_API_TOKEN` through the host's private environment configuration and set `VELA_API_URL` to the numeric loopback origin (default `http://127.0.0.1:3000`). Never put tokens in arguments, tool inputs or committed configuration. Launch the node entry point directly so stdout contains only MCP protocol messages.

Tools: `vela_models`, `vela_balance`, `vela_projects`, `vela_project_generators`, `vela_assets`, `vela_generation_quote`. All are bounded and annotated read-only. No file bytes, signed URLs, provider keys, purchases, credential management or stock tools are exposed.

The pinned official SDK negotiates protocol versions through 2025-11-25. Newer 2026-07-28 protocol compatibility and hosted OAuth/Streamable HTTP are future work; no user's actual ChatGPT/Claude account has been connected or tested.
