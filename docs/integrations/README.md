# Vela integration roadmap

Updated 2026-11-24. All delivery in this pass is local. Hosting, public OAuth connections, paid API dispatch and plugin publication are separate release steps.

User-facing documentation is available in the app at `/help`, with API and MCP guides, searchable articles and copyable examples. Its source is `frontend/app/entities/help/articles.ts`; the pages share the product's design tokens. These architecture notes remain the deeper implementation reference.

## Five workstreams

| Workstream | Delivered boundary | Remaining boundary |
| --- | --- | --- |
| Studio fixes | Clear prompt in both editors with scoped keyboard Undo/Redo and autosave; reuse the connected or nearest matching reference by durable asset/kind/published version; retain exact Start/End selections and deliberate manual copies | New editing tools, audio controls and mixed frame/reference modes need separate backend/provider contracts |
| Stock | [Source, API, pricing and license research](magnific-stock-research.md), including concrete provider questions | Magnific's ordinary subscription does not authorize Vela's competing AI suite or its stock-to-AI-reference workflow; written rights and pricing needed before a catalog is connected |
| Developer API | [Local scoped credentials and versioned read/quote endpoints](api-mcp-mvp.md) over existing account services | Paid dispatch, job polling, uploads and private media delivery are not exposed through these credentials |
| MCP | [Local stdio adapter](../../integrations/vela-mcp/README.md) with six tools using the same API | A hosted HTTPS MCP endpoint and managed OAuth are required for remote Claude/ChatGPT connections; local stdio is not a pasteable connector URL |
| Figma | [Buildable offline prototype and feasibility plan](figma-plugin.md); approved local export, synthetic preview and non-destructive image-fill insertion | Real Figma host validation, account connection, network/API adapter and publication review |

## Shared architecture

```mermaid
flowchart LR
  Studio[Studio + Clerk session] --> Services[Vela account, project and billing services]
  Local[Local stdio MCP client] --> MCP[Vela MCP adapter]
  MCP --> API[Local versioned API + scoped PAT]
  API --> Services
  Services --> DB[(PostgreSQL)]
  Future[Future hosted MCP / Figma adapter] -. managed OAuth + reviewed write flow .-> Services
```

Authentication resolves the account on the server. Existing blocking, legal acceptance, model/content restrictions, ownership and pricing remain authoritative. Reading a balance or obtaining a quote does not spend tokens or authorize a generation. The local developer API requires migration 010 and an explicit development-only feature flag; no real API credential is pre-created.

## Execution order for a connected release

1. Validate the local developer credential lifecycle with the owner's existing Clerk session in the intended development environment. Never provide an authentication bypass or place tokens in chat/source control.
2. Extend the existing generation lifecycle with a separate write scope, exact price/revision approval, idempotent dispatch, job polling and owner-scoped media retrieval. Exercise lost responses, stale quotes and failed delivery before enabling paid tools.
3. Choose hosting/domain and an established OAuth provider implementation. Add HTTPS MCP transport and test actual Claude and ChatGPT account eligibility, authorization, revocation and protocol compatibility.
4. Bind the Figma plugin to that reviewed API/auth/media contract. Test in native Figma before publication; raster image fills do not constitute editable vector generation.
5. Connect a stock source only after the intended display/import/AI-reference/export rights and end-user licensing are established. An owned, directly licensed reference collection is the initial alternative; do not clone a third-party catalog.

The exact API contract and limits are in the API/MCP document. Figma's illustrative future endpoint names are requirements to reconcile with that contract, not routes already implemented. No public connector, generation capability or stock entitlement should be advertised solely because this foundation builds successfully.

## Verification

The frontend CI job covers Studio and server regressions. A separate integration job installs locked dependencies and checks the stdio MCP package and offline Figma package, without provider credentials or paid requests. Each package README documents local commands and runtime limitations. The Figma tests use a mock host; only an actual Figma session can verify its native behavior.

The integrated local checkout passed 123 server tests (zero skipped), the Studio/live/admin/legal client checks, legal export consistency, Nuxt typecheck and a production build. The isolated MCP package passed all 3 tests, including a real stdio subprocess; the Figma package passed typecheck, build and all 20 tests. The new CI job is prepared locally and has not yet run on GitHub.

Migration 010 is applied to the existing local preview database without resetting its data. Developer credentials and usage records remain empty, the developer API is disabled, and its routes return 404. No real acceptance, API credential or paid generation was created for verification.

Native Chrome checks covered inline/expanded clearing, toolbar Undo and reuse through the reference menu. That pass exposed a keyboard Undo bug, now fixed and covered by mounted Vue keydown regression tests. A final native retest after the fix was blocked by the computer-use connection (`cgWindowNotFound`); native keyboard acceptance remains to be repeated. The Figma prototype has not been run inside the actual Figma host.
