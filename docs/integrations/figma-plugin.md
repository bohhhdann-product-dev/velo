# Vela Figma plugin feasibility and MVP

Research date: **2026-11-24**. Source links below were consulted on that date. Status: **offline development prototype**, with no Figma account installation, document upload, live generation, authorization grant, or publication performed. The isolated package is [`plugins/figma`](../../plugins/figma/README.md).

## Recommendation and smallest useful workflow

A conventional Figma Design plugin is technically feasible: select a frame/image, approve its export, generate an image through the existing Vela backend, preview the finished result, and explicitly import it as a new rectangle with an image fill. This saves the manual export/download/import loop while keeping the original design intact. Figma MCP is not the implementation of this plugin, and the plugin should not expose an MCP server.

The first connected release should offer one image-generation flow and one output at a time. Keep the plugin UI focused on the selected reference, prompt, supported image model, estimated credit cost, job state, and import. Defer stock browsing, batch actions, video, vector generation, and replacing existing fills. The current prototype deliberately omits prompt/model controls because there is no real generation connection to configure.

Proposed connected flow:

1. Inspect the selected layer's name/type/dimensions locally; explain that frame contents will be flattened.
2. Obtain explicit per-export permission, export a bounded PNG, and show the exact preview.
3. Separately explain which pixels/prompt go to Vela and its chosen provider, retention, and credit cost; obtain a deliberate **Generate** action before upload/billing. A local-export checkbox is not provider-processing or paid-generation consent.
4. Submit via central API, persist only a resumable job identifier if needed, and poll with bounded backoff. Report queued/running/failed/cancelled states honestly.
5. Download the completed raster through Vela, validate size/type, show the final preview, and require **Import**. Preserve the source and place a new image-filled rectangle beside it.

These are product proposals, not claims about an implemented API or captured user consent.

## Platform facts and design decisions

| Area | Verified platform behavior | Vela decision |
| --- | --- | --- |
| Main/UI | Main runs in a sandbox and accesses the scene; the iframe UI supplies browser APIs. They exchange messages. [How plugins run](https://developers.figma.com/docs/plugins/how-plugins-run/) | Bundle both locally. Main owns selection/export/insertion. Future network/auth work belongs in a reviewed UI adapter. |
| Manifest | New plugins require `documentAccess: "dynamic-page"`. `networkAccess.allowedDomains` controls direct network access; `"none"` blocks it. `devAllowedDomains` is for development. [Manifest](https://developers.figma.com/docs/plugins/manifest/) | Demo uses `none`, no remote iframe/scripts, no proposed/private API flags. A connected release must list exact Vela/auth/media origins after deployment choices exist. No wildcard or tunnel is assumed. |
| Document access | Current-page selection is available through Plugin API; pages load dynamically. [Document access](https://developers.figma.com/docs/plugins/accessing-document/) | Read selection only after Inspect. Do not traverse the full document or load other pages. `dynamic-page` is a loading policy, not a security sandbox restricting access to selected nodes. |
| Additional permissions | Manifest permissions include user, active-user, file-user, payments and team-library APIs. [Manifest permissions](https://developers.figma.com/docs/plugins/manifest/#permissions-pluginpermissiontype) | None needed for this workflow. No Figma identity, file key, REST token, collaborators, library access, or Figma OAuth scopes are requested. The backend receives an approved raster, not a Figma file. |
| Selection export | `exportAsync` returns encoded bytes for PNG. [Export API](https://developers.figma.com/docs/plugins/api/properties/nodes-exportasync/) | Restrict the demo to one frame or image-filled rectangle. Main validates selection and explicit consent, uses bounded PNG export, and discards results if selection/page changes during export. |
| Image import | `createImage(Uint8Array)` supports PNG/JPEG/GIF, up to 4,096 pixels per side; the handle becomes an image paint on a shape. [createImage](https://developers.figma.com/docs/plugins/api/properties/figma-createimage/) | Native `createRectangle` plus `IMAGE` fill; no destructive replacement. Keep raster assets within native limits. Demo is much smaller. |
| Fetching media | Image URLs can be blocked by CORS; byte transfer avoids needing the main code to fetch a provider URL. [Working with images](https://developers.figma.com/docs/plugins/working-with-images/) | Future UI downloads only authorized Vela image bytes, then hands bounded bytes to main. No arbitrary URL import or provider key in the bundle. |
| Storage | `clientStorage` is plugin-local, not synced with the document, limited to 5 MB, clearable, and not secure against the local user. [clientStorage](https://developers.figma.com/docs/plugins/api/figma-clientStorage/) | Demo stores nothing persistently. Later use only central-auth-approved session material/preferences; never provider secrets, document pixels, or credentials in node pluginData. Provide logout/revocation and handle missing storage. |

The demo's additional bounds are product choices: reference longest edge ≤1,024 pixels, file ≤4 MiB, selected geometry ≤32,768 units per side, no zero-size/non-finite bounds. Main accepts exact message shapes, rejects unapproved exports/stale result IDs, and imports only its own fixture. A PNG header check is not full image validation; native decoding remains authoritative. Selection changes invalidate local consent; same-geometry content edits are not revision-tracked. Rendering a deeply nested frame may still be expensive even within these pixel bounds.

## What Magnific offers

Magnific's [/plugins directory](https://www.magnific.com/plugins) lists Figma alongside other editors and presents shared account/credits across integrations. Its Figma entry promotes generation, upscaling, background removal, and relighting.

The [Figma offering](https://www.magnific.com/plugins/figma) additionally advertises editable vector generation, upscaling to 16×/10K, stock, camera changes, and a shared web account. Installation is advertised as free, while generation uses credits and requires an account/internet connection. These are vendor claims; this research did not install or benchmark the plugin. Its claims do not establish how every high-resolution or vector asset is represented internally in Figma.

| Dimension | Magnific's advertised offer | Vela MVP proposal |
| --- | --- | --- |
| Breadth | Creative suite plus stock inside Figma | One approved-reference image job |
| Identity/billing | Existing account and credits | Reuse central Vela authentication and billing |
| Insertion | Images and editable vector output | Raster image fill only |
| Current proof | Public marketing, not hands-on validation here | Buildable offline bridge and mock-host tests |

Vela can match the useful reference-to-result loop without pretending to match the full suite. Differentiation for publication must be concrete: access to the user's Vela workflow/assets/models and consistent job/billing behavior. A competitor's listing does not guarantee approval for a new plugin.

## Raster, vectors, and video boundaries

An editable **image fill** means a native shape whose raster can be cropped/replaced/resized. It does not mean reconstructed vector paths, editable text, or semantic layers. Real vectors require an actual vector-producing model or a separate vectorization step plus validated native paths/SVG import and quality checks. Wrapping a PNG inside SVG does not vectorize it. No vectorization is implemented or promised here.

Video is possible in the platform but outside this MVP. `createVideoAsync` creates a video handle for a video fill; current docs list MP4/MOV/WebM, up to 100 MB, with new video insertion limited by the file's team plan. Starter files cannot receive new uploads through that API. A video fill is not an editable video timeline. [Video creation](https://developers.figma.com/docs/plugins/api/properties/figma-createvideoasync/)

Current export docs also describe MP4/GIF/WebM export for animated top-level frames in Figma; nested frames or individual animated layers do not qualify directly. That does not turn Vela-generated footage into scene layers or make video support a trivial PNG extension. Defer plan checks, playback/codec verification, longer job handling, and video-specific consent/bounds. [Video export restrictions](https://developers.figma.com/docs/plugins/api/properties/nodes-exportasync/)

## Authentication later: central API owns the contract

The plugin authenticates to **Vela**, not to the Figma REST API. Do not ask users for provider secrets or personal Figma access tokens. Do not duplicate the central API agent's authentication implementation.

Figma's OAuth guide explains that desktop login opens an external browser without a usable `window.opener` return path. Its documented approach uses a public HTTPS intermediary; it recommends PKCE where supported, and requires testing browser and desktop flows. Local custom-URI or loopback-server assumptions do not apply to the plugin sandbox. [OAuth with plugins](https://developers.figma.com/docs/plugins/oauth-with-plugins/)

Proposed later integration: a public client authorization-code flow with PKCE S256, central API-defined transaction/state and redirect handling, short-lived credentials, expiry/revocation, and a clearly bounded way for the plugin to receive the authorization result. The central auth owner must decide the browser-to-plugin handoff before implementation; this plan does not create a new relay, callback server, tunnel, OAuth client, or endpoint contract. Bind any completion to the initiating transaction and code verifier; never accept a bearer token in an arbitrary cross-window message. A hosted auth iframe must restrict message origin/audience and plugin identity as described in the Figma guide. The current opaque local UI bridge carries no tokens.

The local-first Nuxt application is not automatically reachable from Figma or from an external browser auth flow. A connected release requires an agreed reachable HTTPS API, CORS behavior tested in Figma, and deployment ownership. No public exposure of the local development server is proposed.

## Minimal central API capabilities requested

The following **illustrative routes are requirements to reconcile with the central API contract**, not existing endpoints, reserved names, or code bindings. The plugin currently contains no URLs or networking adapter.

| Capability / illustrative endpoint | Minimum contract |
| --- | --- |
| `GET /v1/capabilities` | Allowed image models, reference support, image bounds/formats and cost information; authenticated account entitlement context where needed. |
| `POST /v1/reference-assets` | Authorized bounded PNG upload, server-side decoding/limits, owner-scoped asset ID, retention/deletion policy; no file/tree metadata necessary. A centrally designed upload protocol can replace this route. |
| `POST /v1/image-jobs` | Prompt, model, owned reference asset ID, output settings, idempotency key, applicable legal/consent evidence and explicit paid-generation action; return job ID and cost state. |
| `GET /v1/jobs/{id}` | Owner-scoped queued/running/succeeded/failed/cancelled state, safe errors, retry guidance and completed asset descriptor. No provider secrets. |
| `GET /v1/assets/{id}/content` | Authorized raster bytes and trustworthy MIME/length/dimensions; native import-compatible rendition ≤4,096 pixels per side. Avoid arbitrary provider redirects; any media host needs manifest/CORS review. |
| Central session/auth/logout endpoints | PKCE and handoff contract, scope/expiry/revocation; routes intentionally unspecified until central API design is approved. |

Every job/asset operation needs authentication, authorization, rate limits, bounded payloads, and consistent billing/refund semantics on the backend. Account deletion and reference retention must follow central policy; a reference-delete operation is needed if the approved retention design exposes explicit deletion. A cancellation operation is optional only if the UI accurately says closing/stopping polling does not cancel the backend job or refund credits. The future UI must validate completed asset descriptors and bytes rather than trusting a job's URL blindly.

## Prototype evidence and remaining release gates

The self-contained package pins TypeScript, esbuild and official Figma typings in its own lockfile. `npm run check` performs a typecheck, bundles main/UI, and exercises the actual main bundle in a mock Figma host. Tests cover consent, strict messages, selection/type/geometry bounds, PNG limits, export races, stale/duplicate imports, page changes, placement, source/selection preservation, rollback, and offline manifest/output. No shared frontend/backend package or lockfile is changed.

No live Figma runtime validation was performed. The manifest deliberately has no assigned plugin ID; the owner must obtain one through the supported development flow in a later authorized session. Build artifacts exist locally in ignored `plugins/figma/dist`, not as a published plugin. A future manual test should cover browser/desktop, nested/rotated references, auto-layout, component instances, document changes during work, native Undo, read-only files, PNG decode, and scrolling/keyboard use of the UI. Native host behavior cannot be proved by the mock tests. Figma's publishing checklist explicitly calls out selection cases, deleted nodes, rotation, large documents and offline behavior. [Publishing checklist](https://developers.figma.com/docs/plugins/publishing/)

Before public distribution, complete the real backend/auth/media adapter, real integration tests, least-privilege manifest origins, support contact, accurate screenshots/account-credit disclosures, and privacy/retention documents. Figma Community listing requires review; material changes may require re-review. Current guidelines generally reject general-purpose AI chat/BYOK interfaces and plugins exposing MCP/programmatic AI access to files, and warn about duplicating native AI/paid capabilities. This focused Vela asset workflow still needs eligibility review; approval is not guaranteed. The offline demo is not a complete product to submit. [Review guidelines](https://help.figma.com/hc/en-us/articles/360039958914-Plugin-and-widget-review-guidelines)

Nothing in this document authorizes installation, deployment, publication, account creation, provider execution, or user-data transfer. Those actions were not performed by this research/prototype task.
