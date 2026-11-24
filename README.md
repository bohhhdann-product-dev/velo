# Vela

A visual studio for building image and video ideas from references, prompts and photo-based characters.

## Current scope

Nuxt 4 serves both the Vue canvas and a Nitro API. Clerk authenticates users, PostgreSQL stores projects and character documents, and private storage holds normalized photos and reference sheets. Storage supports S3 and a local development directory outside the web root.

There are two explicit modes:

- **Demo:** an in-memory design sandbox with sample media and simulated generations.
- **Live:** authenticated projects, uploads, library, favorites and characters, plus durable BytePlus ModelArk and Voplica generation jobs and a PostgreSQL-backed token wallet. Generation requires server credentials, model access, verified pricing and the explicit worker; successful generation results are never simulated in live mode. The optional development checkout simulates payment only, and is clearly labeled as a test.

No Encore or separate microservices are required.

The generation adapters and worker are implemented. See [ModelArk setup](docs/modelark-setup.md) and [Voplica / MiniMax setup](docs/voplica-setup.md) for activation, supported models and recovery. Character-video requirements differ by provider.

ModelArk supports Seedream 5 Pro and Seedance 2.5, 2.5 Flash, 2.0, 2.0 Fast and 2.0 Mini with separate model routing and limits. From `frontend/`, `pnpm modelark:check` checks key/catalog access without generating or charging; it does not certify account activation or paid inference.

Tokens are non-transferable Vela usage units: 1 token represents $0.001 of retail usage, with 500 welcome tokens granted once per account. Server-side quotes include output count and applicable image-reference costs. Generation reserves tokens, successful delivery spends them, and confirmed failure or cancellation returns the hold. Real payment processing is not connected; Voplica generation remains blocked pending a verified tariff.

## Local setup

Requirements: Node.js 24, pnpm 10 and Docker. Use a Clerk Development application for local sign-in.

```sh
docker compose up -d
cd frontend
pnpm install
cp .env.example .env
```

For demo mode, run `pnpm dev --host 127.0.0.1 --port 3457`.

For live mode, configure `.env`:

1. Set `NUXT_PUBLIC_APP_MODE=live`.
2. Set the existing application's `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` and `CLERK_ISSUER_URL` (the HTTPS Clerk instance domain).
3. Keep the local `DATABASE_URL` from the example, or supply your PostgreSQL connection.
4. Choose local media storage or configure a private S3 bucket and AWS credentials through the standard SDK credential chain.
5. Set `VELA_ALLOWED_ORIGINS` to the exact origins where you open Vela.

```sh
pnpm db:migrate
pnpm dev --host 127.0.0.1 --port 3457
```

Open http://127.0.0.1:3457 for the public landing. **Try Vela** opens registration; **Log in** opens sign-in. Both remain inside Vela. `/studio` opens your first saved project or creates an empty one after authentication. Upload a reference and edit its prompt; reloading should restore the saved board. The status beside the project tells you when changes have reached the server.

The homepage is prerendered HTML; workspace routes remain client-rendered and protected by the existing session/API checks. See [landing research and acceptance](docs/landing-research.md) for the design rationale and preview limitations.

To preview purchasing, apply migrations through `007_token_wallet.sql`, set `VELA_DEMO_PAYMENTS_ENABLED=true` in the local server environment, restart the app and open `/billing`. Test purchases persist tokens but charge no money. This checkout is hard-disabled in production. Accounts with test purchases cannot spend on real providers unless the separate development-only `VELA_ALLOW_DEMO_PROVIDER_SPEND=true` override is deliberately enabled; keep it false for ordinary UI testing. See [billing operations](docs/backend-setup.md#tokens-and-test-checkout).

Secrets belong in the ignored `.env` file or the deployment's secret store. Never add them to source control. For an existing Clerk application, the official CLI can pull keys directly to `.env` after `clerk auth login`; do not provision a replacement application.

## Checks

The [integration roadmap](docs/integrations/README.md) covers the local developer API/MCP foundation, offline Figma prototype and stock licensing research. These are separate from live generation: the developer API is disabled by default and cannot dispatch paid jobs, and the Figma demo has no network connection.

Open `/help` in the running app for the public help center: local setup, API authentication and endpoint reference, MCP configuration, and troubleshooting. It is linked from the landing footer and workspace sidebar and does not require sign-in. The guides describe the current development preview; they do not enable the API or create credentials.

The workspace sidebar also has **API & MCP** at `/integrations`. With migrations applied and `VELA_DEVELOPER_API_ENABLED=true` in the local server environment, signed-in users can create scoped expiring keys, revoke them, and prepare a private MCP configuration for their desktop client. Configuration values are filled in automatically; the user still adds the configuration to their client. Hosted OAuth and paid API dispatch are not available.

```sh
cd frontend
pnpm test:studio
pnpm test:live
pnpm test:help
pnpm test:developer
pnpm test:server
pnpm typecheck
pnpm build
```

Database integration tests additionally require `VELA_TEST_DATABASE_URL` pointing to an isolated local PostgreSQL database. Tests use unique schemas and local temporary media storage; they never need Clerk secrets or real S3 files. See [backend setup](docs/backend-setup.md) for verification and operations.

## Structure

```text
frontend/app/                 Vue features, stores, canvas and persistence client
frontend/server/api/          Authenticated Nitro HTTP endpoints
frontend/server/services/     Project, private-media and character workflows
frontend/server/db/migrations Versioned SQL migrations
frontend/scripts/             Migrations and regression checks
frontend/tests/               Persistence, auth and media tests
docker-compose.yaml           Local PostgreSQL with a persistent volume
```

[Backend architecture and delivery sequence](docs/backend-plan.md) · [Design system](docs/design-system.md)
