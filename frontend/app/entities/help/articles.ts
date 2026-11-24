import type { HelpArticle } from './types'

export const HELP_ARTICLES: HelpArticle[] = [
  {
    slug: 'getting-started', title: 'Start with the API or MCP',
    summary: 'Choose a connection, see what works today, and prepare your local environment.',
    category: 'Start here', updated: '2026-11-24', sections: [
      { id: 'choose-a-connection', title: 'Choose a connection', blocks: [
        { type: 'paragraph', text: 'Use the API to write scripts or integrate your application. Use MCP to let an assistant read your Vela projects, check your balance or estimate a saved scene. Both use the same account permissions and pricing service.' },
        { type: 'table', columns: ['Connection', 'How it runs', 'Best for'], rows: [
          ['API', 'HTTP requests to your local Vela server', 'Scripts and custom integrations'],
          ['MCP', 'A local process launched by a compatible assistant', 'Asking about your workspace'],
        ] },
        { type: 'note', title: 'Local developer preview', text: 'The developer API is disabled by default and cannot run in production. These instructions require an existing local Vela checkout. There is no public API base URL or hosted MCP connector yet.' },
      ] },
      { id: 'available-today', title: 'What you can do today', blocks: [
        { type: 'list', items: [
          'List model IDs and configured capabilities available to your account.',
          'Read total, reserved and available Vela tokens.',
          'List your saved projects and generator nodes.',
          'Read file metadata such as dimensions and size.',
          'Estimate tokens for a saved generator at a specific project revision.',
        ] },
        { type: 'paragraph', text: 'These operations spend no Vela tokens and make no provider requests. They cannot generate media, upload or download files, purchase tokens or edit projects. Your assistant service may charge separately. A model listing or successful quote does not prove generation is enabled.' },
      ] },
      { id: 'prepare-local-vela', title: 'Prepare local Vela', blocks: [
        { type: 'list', ordered: true, items: [
          'Use your configured Vela repository with Node 22+, the project’s pnpm version, PostgreSQL and working Clerk development sign-in.',
          'Check that frontend/.env points to the intended local database. Apply pending migrations through the existing migrator; migration 010 adds developer credentials. Do not reset existing data.',
          'Set VELA_DEVELOPER_API_ENABLED=true in frontend/.env and restart the development server, bound to 127.0.0.1. Do not expose it through a tunnel or reverse proxy.',
          'Set NUXT_PUBLIC_APP_MODE=live and use verified Clerk sign-in (VELA_AUTH_MODE=clerk). Local auth and the seeded demo cannot issue credentials. VELA_ALLOWED_ORIGINS must include your exact browser origin.',
          'Open /studio, sign in and complete any required legal review yourself. Save a project with a generator to request a quote.',
          'Open API & MCP in the workspace sidebar to manage keys and prepare a client configuration. Demo mode and a disabled developer API cannot create working keys.',
        ] },
        { type: 'code', label: 'From the Vela repository root', language: 'sh', value: 'cd frontend\npnpm db:migrate\npnpm dev --host 127.0.0.1 --port 3457' },
        { type: 'paragraph', text: 'Examples use http://127.0.0.1:3457. Change the port consistently if needed. Enabling the developer API does not enable provider generation.' },
        { type: 'links', items: [
          { label: 'Open API & MCP settings', href: '/integrations' },
          { label: 'Create a credential and make your first request', href: '/help/api' },
          { label: 'Connect an MCP client', href: '/help/mcp' },
        ] },
      ] },
    ],
  },
  {
    slug: 'api', title: 'Make your first API request',
    summary: 'Create a scoped credential, call the API and revoke access when you are finished.',
    category: 'API', updated: '2026-11-24', sections: [
      { id: 'authentication', title: 'Two credentials, two purposes', blocks: [
        { type: 'paragraph', text: 'A verified Clerk session manages Vela API credentials. A Vela personal access token, beginning with vela_pat_, authenticates /api/v1 requests. Provider keys, demo credentials and Clerk tokens cannot substitute for a Vela personal access token.' },
        { type: 'paragraph', text: 'Use narrow scopes and an expiry of 1–90 days. Each account can have 10 active and 100 lifetime stored credentials. Revocation or expiry denies subsequent requests; a previously admitted read may finish.' },
      ] },
      { id: 'create-a-credential', title: 'Create a credential', blocks: [
        { type: 'list', ordered: true, items: [
          'Open API & MCP in the workspace sidebar, then API keys. Sign in with your Vela account and complete any required legal review.',
          'Enter a name that identifies the intended script or client. Choose only the permissions it needs and an expiry of 7, 30 or 90 days.',
          'Create the key. Copy it from the once-only reveal into a private secret store, or use it immediately to prepare an MCP client configuration.',
          'Use Test API access to check the key against Vela. This does not connect Claude or ChatGPT and does not generate media.',
        ] },
        { type: 'note', title: 'Save the key before closing', text: 'The key is held only in the current UI session. Vela does not retain it in browser storage. Once the reveal is dismissed, the page is left or the account changes, the original secret cannot be recovered from the key list. Never put it in a URL, source control or an assistant conversation.' },
        { type: 'paragraph', text: 'Remove unnecessary scopes. The server stores a hash and cannot reveal the token again. If the creation response is lost, list and revoke the unused credential before creating another. Do not blindly retry creation.' },
        { type: 'links', items: [{ label: 'Manage API keys', href: '/integrations' }] },
      ] },
      { id: 'first-request', title: 'Make a request', blocks: [
        { type: 'paragraph', text: 'In a private Bash or Zsh terminal, enter the issued token at the hidden prompt. Its value is not part of the command or shell history. Disable shell tracing and shared recording. curl receives its authorization header through standard input rather than a literal secret in process arguments.' },
        { type: 'code', label: 'Set the local connection', language: 'sh', value: `export VELA_API_URL='http://127.0.0.1:3457'
printf 'Vela API token: '
IFS= read -r -s VELA_API_TOKEN
printf '\\n'
export VELA_API_TOKEN

vela_get() {
  printf 'header = "Authorization: Bearer %s"\\n' "$VELA_API_TOKEN" |
    curl --fail-with-body --silent --show-error --config - \\
      "$VELA_API_URL/api/v1/$1"
}
vela_get balance` },
        { type: 'code', label: 'Illustrative response — your amounts will differ', language: 'json', value: '{\n  "totalTokens": 500,\n  "reservedTokens": 0,\n  "availableTokens": 500,\n  "unit": "vela_token"\n}' },
        { type: 'paragraph', text: 'This read does not grant welcome tokens; an account without ledger entries returns zero. Treat responses as private data. When finished, run unset VELA_API_TOKEN and close assistant processes that inherited it.' },
      ] },
      { id: 'manage-access', title: 'List, rotate and revoke', blocks: [
        { type: 'paragraph', text: 'API & MCP lists your key names, permissions, expiry and last API use. Revoke a key when it is lost or no longer needed. Last API use means a request was admitted; it does not identify a connected assistant or prove that its last operation succeeded.' },
        { type: 'paragraph', text: 'To rotate, create a replacement, update your private client configuration, then revoke the old key. To prepare a new MCP configuration after closing the reveal, create a dedicated new key; the list cannot recover an existing secret.' },
        { type: 'paragraph', text: 'For developers building their own credential interface, these management endpoints remain available:' },
        { type: 'table', columns: ['Method and path', 'Result'], rows: [
          ['GET /api/developer/credentials', '{ credentials: [...] } — metadata only'],
          ['POST /api/developer/credentials', '{ credential, token } — token returned once'],
          ['DELETE /api/developer/credentials/:id', '{ revoked: true, id }'],
        ] },
        { type: 'paragraph', text: 'Management requires a fresh verified Clerk session bearer and an allowed origin. A personal access token cannot manage credentials. POST accepts name, scopes and expiresInDays (1–90); metadata includes id, name, scopes, createdAt, expiresAt, revokedAt and lastUsedAt. Repeated revocation of the same owned credential is safe.' },
        { type: 'links', items: [{ label: 'All endpoints, scopes and limits', href: '/help/api-reference' }] },
      ] },
    ],
  },
  {
    slug: 'api-reference', title: 'API reference',
    summary: 'The six operations, scopes, pagination and saved-generator quote flow.',
    category: 'API', updated: '2026-11-24', sections: [
      { id: 'endpoints', title: 'Endpoints and scopes', blocks: [
        { type: 'paragraph', text: 'Base path: /api/v1 on your local origin. Send Authorization: Bearer followed by your Vela token. The account comes from that token; there is no ownerId parameter.' },
        { type: 'table', columns: ['Operation', 'Scope', 'Response'], rows: [
          ['GET /models', 'models:read', 'models: ID, mode and capabilities; generationDispatchAvailable: false'],
          ['GET /balance', 'balance:read', 'totalTokens, reservedTokens, availableTokens, unit: vela_token'],
          ['GET /projects', 'projects:read', 'items: id, title, revision, updatedAt; nextOffset'],
          ['GET /projects/:id/generators', 'projects:read', 'items: id, modelId, mode; nextOffset; revision'],
          ['GET /assets', 'assets:read', 'items: id, name, kind, mimeType, width, height, sizeBytes, createdAt; nextOffset'],
          ['POST /projects/:id/generation-quote', 'generations:quote', 'quote, revision, dispatchAvailable: false, consumesTokens: false'],
        ] },
        { type: 'paragraph', text: 'Only your non-deleted projects and assets are returned. Prompts, full boards, file URLs and media bytes are excluded. Model access follows account restrictions. The catalog may contain disabled capabilities; it is not a provider readiness check.' },
      ] },
      { id: 'pagination', title: 'Pagination', blocks: [
        { type: 'paragraph', text: 'Projects, generators and assets accept limit 1–50 (default 20) and offset 0–10000 (default 0). Follow nextOffset; null means the end. Unknown query fields are rejected on these lists.' },
        { type: 'code', label: 'Using the quickstart’s vela_get helper', language: 'sh', value: 'vela_get "projects?limit=20&offset=0"\nvela_get "projects/PROJECT_ID/generators?limit=20&offset=0"\nvela_get "assets?limit=20&offset=0"' },
        { type: 'paragraph', text: 'Replace PROJECT_ID with a returned ID. Concurrent edits can reorder pages; restart a listing for a fresh view. Each generator page and its revision come from one database snapshot.' },
      ] },
      { id: 'quote-a-generator', title: 'Quote a saved generator', blocks: [
        { type: 'list', ordered: true, items: [
          'Edit the prompt, references and model in Studio; wait for the project to save.',
          'List projects, then GET /projects/:id/generators. Keep its returned generator ID and revision.',
          'POST the two fields below to /projects/:id/generation-quote with Content-Type: application/json. Replace the example values.',
          'Read quote.totalTokens for the batch estimate. On 409, fetch the generators again and re-quote.',
        ] },
        { type: 'code', label: 'Quote request body', language: 'json', value: '{\n  "generatorId": "SAVED_GENERATOR_ID",\n  "expectedRevision": 1\n}' },
        { type: 'table', columns: ['Quote field', 'Meaning'], rows: [
          ['version', 'Pricing version used'],
          ['perTakeTokens / totalTokens', 'Token price per output / total token price for the batch'],
          ['discountPercent', 'Applied account discount'],
          ['referenceSurchargeTokens', 'Reference increment per output, when applicable'],
          ['estimated', 'Whether provider-cost calculation is estimated'],
          ['providerCostUsd / retailUsd', 'Calculated provider / Vela amounts for the batch'],
        ] },
        { type: 'paragraph', text: 'The server validates saved settings, references and account policy. Reference surcharges depend on the model; do not add a blanket surcharge. Missing verified pricing returns 503. A quote neither reserves tokens nor authorizes generation. There is no generation-dispatch endpoint in this API.' },
      ] },
      { id: 'limits', title: 'Request limits', blocks: [
        { type: 'list', items: [
          '60 authenticated, correctly scoped requests per minute per account, shared across credentials.',
          'API 429 responses include Retry-After: 60. Wait and retry with a small random delay.',
          'Quote JSON: at most 1,024 bytes. Credential creation JSON: at most 2,048 bytes.',
          'Project and generator IDs: 1–128 letters, digits, underscores or hyphens. expectedRevision: positive integer.',
        ] },
        { type: 'links', items: [{ label: 'Understand an API error', href: '/help/troubleshooting' }] },
      ] },
    ],
  },
  {
    slug: 'mcp', title: 'Connect an assistant with MCP',
    summary: 'Prepare a client configuration in Vela, then connect a supported local assistant.',
    category: 'MCP', updated: '2026-11-24', sections: [
      { id: 'how-it-connects', title: 'How it connects', blocks: [
        { type: 'paragraph', text: 'A compatible client launches the adapter as a local stdio process. It calls your local Vela API with a scoped token. The assistant receives requested account metadata, so use a client you trust with that information.' },
        { type: 'note', title: 'Local and remote connections differ', text: 'Supported Claude Desktop, Claude Code, ChatGPT desktop and Codex configurations can run local stdio servers. Availability depends on client and version. A remote web connector needs a hosted endpoint; Vela does not provide hosted HTTPS MCP or OAuth account linking yet.' },
      ] },
      { id: 'setup-in-vela', title: 'Prepare your configuration in Vela', blocks: [
        { type: 'list', ordered: true, items: [
          'Open API & MCP → MCP setup and choose Claude Desktop or ChatGPT / Codex.',
          'Create a dedicated key with the permissions your assistant needs. Keep its once-only reveal open while preparing the configuration.',
          'Vela fills in the local API origin, Node executable and adapter path from the running server. Copy or download the generated configuration.',
          'Merge the Vela entry into your private client configuration, preserving other servers. Keep Vela running on this same computer and reconnect or restart the client.',
          'Ask the assistant to list your Vela projects. Check its own MCP status if the tools do not appear.',
        ] },
        { type: 'note', title: 'The generated configuration contains your key', text: 'Treat the copied or downloaded JSON/TOML as a secret. Keep it outside version control and shared folders; restrict local file access. Vela holds it in memory for this reveal, but your saved client configuration contains the key in plain text. Never paste it into a chat or overwrite your entire existing configuration with the generated fragment.' },
        { type: 'paragraph', text: 'Claude Desktop uses an entry under mcpServers in its JSON configuration. ChatGPT desktop and Codex share entries under mcp_servers in config.toml on the same local host. Do not create a duplicate vela entry; update the existing one deliberately. A successful Test API access result verifies the Vela key, not the external client connection.' },
        { type: 'links', items: [{ label: 'Open MCP setup', href: '/integrations?tab=mcp' }] },
      ] },
      { id: 'install-and-configure', title: 'Adapter prerequisites and CLI alternative', blocks: [
        { type: 'paragraph', text: 'The generated configuration assumes the local adapter dependencies are installed. On a fresh checkout, install them from the Vela repository root:' },
        { type: 'code', label: 'From the Vela repository root', language: 'sh', value: 'cd integrations/vela-mcp\nnpm ci --ignore-scripts\nnpm test' },
        { type: 'paragraph', text: 'For a CLI setup that keeps the token out of command arguments and the client configuration, create a private file outside Git, for example ~/.config/vela/mcp.env, containing only VELA_API_URL and VELA_API_TOKEN. Set owner-only permissions (chmod 600). Replace the placeholder with your issued token using a private editor. Never use the frontend’s entire .env: it contains unrelated server secrets.' },
        { type: 'code', label: 'Private mcp.env — replace the token placeholder', language: 'dotenv', value: 'VELA_API_URL=http://127.0.0.1:3457\nVELA_API_TOKEN=YOUR_ISSUED_VELA_TOKEN' },
        { type: 'table', columns: ['Client setting', 'Value'], rows: [
          ['Transport', 'stdio'],
          ['Command', 'node'],
          ['First argument', '--env-file=/absolute/private/path/mcp.env'],
          ['Second argument', '/absolute/path/to/Vela/integrations/vela-mcp/src/index.mjs'],
        ] },
        { type: 'paragraph', text: 'Node 22+ loads this file before starting the adapter. Replace both absolute paths. This avoids assuming a desktop app inherits your terminal environment or expands shell variables inside JSON. An existing process environment overrides matching env-file values; remove stale VELA_API_URL or VELA_API_TOKEN settings if necessary.' },
        { type: 'paragraph', text: 'Use an HTTP numeric loopback origin: 127.0.0.1 or [::1], with an optional port and no path, credentials, query or fragment. The adapter rejects localhost. Its default port is 3000 if VELA_API_URL is omitted. Launch the node entry point directly; stdout is reserved for MCP messages.' },
      ] },
      { id: 'client-setup', title: 'Connect your client', blocks: [
        { type: 'paragraph', text: 'For the generated Claude Desktop JSON, merge the Vela entry through its local MCP developer configuration and restart the client. For the generated ChatGPT / Codex TOML, merge the Vela table into your private config.toml, or use the client’s MCP settings. The browser does not install or activate the external client for you.' },
        { type: 'code', label: 'Claude Code — replace the two absolute paths', language: 'sh', value: 'claude mcp add --transport stdio --scope local vela -- node \\\n  --env-file=/absolute/private/path/mcp.env \\\n  /absolute/path/to/Vela/integrations/vela-mcp/src/index.mjs' },
        { type: 'paragraph', text: 'For a supported ChatGPT desktop client, open Settings → MCP servers → Add server, select STDIO and enter the command and arguments above. Save and restart or reconnect as the client requires. Check its current guide if these controls differ or are unavailable. A localhost URL entered into a remote web connector is not this setup.' },
        { type: 'links', items: [
          { label: 'Official Claude Desktop local MCP guide', href: 'https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop' },
          { label: 'Official Claude Code local MCP guide', href: 'https://code.claude.com/docs/en/mcp#option-3-add-a-local-stdio-server' },
          { label: 'Official ChatGPT MCP connection guide', href: 'https://learn.chatgpt.com/docs/extend/mcp#configure-in-the-chatgpt-desktop-app' },
        ] },
      ] },
      { id: 'tools', title: 'Available tools', blocks: [
        { type: 'table', columns: ['Tool', 'Arguments', 'Result'], rows: [
          ['vela_models', '{}', 'Model metadata'],
          ['vela_balance', '{}', 'Token totals and reservations'],
          ['vela_projects', 'Optional limit, offset', 'Saved projects'],
          ['vela_project_generators', 'projectId; optional limit, offset', 'Generator IDs and project revision'],
          ['vela_assets', 'Optional limit, offset', 'File metadata, without URLs or bytes'],
          ['vela_generation_quote', 'projectId, generatorId, expectedRevision', 'Saved-generator token estimate'],
        ] },
        { type: 'paragraph', text: 'Pagination uses the API limits. Unknown arguments are rejected. Tools accept no tokens, owner IDs or arbitrary URLs. Each request has a 10-second deadline and 64-KiB response limit.' },
        { type: 'code', label: 'Try asking your assistant', language: 'text', value: 'List my Vela projects and ask which one to inspect.\nThen list its saved generators and estimate the token cost\nfor the generator I choose. Do not generate anything.' },
        { type: 'paragraph', text: 'Fetch the current revision before quoting. All tools are read-only in their product effects. None can generate, download private files, buy tokens or manage credentials.' },
      ] },
      { id: 'compatibility', title: 'Compatibility', blocks: [
        { type: 'paragraph', text: 'The bundled SDK negotiates MCP versions through 2025-11-25. Newer protocol compatibility and real-client acceptance need verification before rollout. The adapter has been tested as a local process; actual user assistant accounts have not been connected during development.' },
        { type: 'links', items: [{ label: 'Troubleshoot the connection', href: '/help/troubleshooting' }] },
      ] },
    ],
  },
  {
    slug: 'troubleshooting', title: 'Troubleshoot API and MCP',
    summary: 'Resolve disabled endpoints, authentication failures, stale quotes and adapter issues.',
    category: 'Support', updated: '2026-11-24', sections: [
      { id: 'http-errors', title: 'HTTP errors', blocks: [
        { type: 'paragraph', text: 'Check the HTTP status first. JSON errors can include data.code, often request_rejected; server failures use unavailable. Do not depend on message wording or include secrets and private account responses in bug reports.' },
        { type: 'table', columns: ['Status', 'What to check'], rows: [
          ['400', 'Validate JSON, IDs, pagination and saved settings. Unknown fields can be rejected.'],
          ['401', 'Use a valid Vela PAT for /api/v1 and a current Clerk session for credential management. Check expiry/revocation.'],
          ['403', 'Check scope, account restrictions and legal review. Management also requires verified Clerk mode and an allowed origin.'],
          ['404', 'Check flag, development mode and loopback address. Otherwise the route/resource may not exist or belong to you.'],
          ['409', 'The project changed: read its generators again and re-quote.'],
          ['413 / 415', 'Reduce JSON size / send Content-Type: application/json.'],
          ['429', 'Wait at least 60 seconds for API limits. Credential lifetime limits need operator attention; revoking does not remove history.'],
          ['503', 'Check database/auth configuration or missing verified pricing. Resolve prerequisites before retrying.'],
        ] },
      ] },
      { id: 'api-returns-404', title: 'Every API request returns 404', blocks: [
        { type: 'list', ordered: true, items: [
          'Set VELA_DEVELOPER_API_ENABLED=true in the intended frontend/.env; restart that server.',
          'Match its URL and port, using the loopback host directly.',
          'Run pnpm dev. A production build always disables the developer API.',
          'Do not try forwarded headers, a public tunnel or a reverse proxy to unlock it.',
        ] },
      ] },
      { id: 'mcp-startup', title: 'The adapter will not start', blocks: [
        { type: 'paragraph', text: 'Check Node 22+, adapter dependencies and the generated absolute paths. If using the CLI alternative, also check the private env file and its permissions. Supply the correct loopback origin and issued token. A configuration failure writes a generic stderr message without echoing secrets.' },
        { type: 'paragraph', text: 'If tools appear but calls fail, test the API directly. Check scope, expiry, account/legal status, rate limits and revision. Use a smaller page if the response exceeds the output limit. MCP tool errors are generic and do not include the HTTP status; no generation was dispatched.' },
      ] },
      { id: 'common-questions', title: 'Common questions', blocks: [
        { type: 'note', title: 'Can I generate through the API or MCP?', text: 'Not in this preview. A quote estimates a saved generator; it does not reserve tokens. No paid dispatch tool or endpoint is exposed.' },
        { type: 'note', title: 'Why are asset names visible but images unavailable?', text: 'Only metadata is exposed. Personal access tokens cannot unlock Studio’s private file routes. Downloads require a future capability.' },
        { type: 'note', title: 'Can I recover a lost token?', text: 'No. Open API & MCP → API keys, revoke the lost key and create a replacement. The list contains metadata only; tokens are returned once.' },
        { type: 'note', title: 'Why is key creation unavailable?', text: 'Key creation requires live mode, a verified Clerk sign-in, current legal review and an enabled local developer API. The seeded demo cannot issue working credentials. Production and remote connector setup remain unavailable.' },
        { type: 'note', title: 'Can a web assistant reach my localhost?', text: 'A remote connector cannot use your machine’s localhost as a hosted endpoint. Use a supported local stdio client; hosted Vela MCP and OAuth are still to come.' },
        { type: 'links', items: [{ label: 'Return to the setup checklist', href: '/help/getting-started' }] },
      ] },
    ],
  },
]
