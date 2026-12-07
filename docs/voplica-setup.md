# Voplica generation in Vela

Vela now has a separate Voplica adapter alongside BytePlus ModelArk. PostgreSQL owns the queue and immutable generation inputs; the explicit worker submits and polls jobs. No Encore, extra queue service, SDK, or public media bucket is needed.

## Paid image smoke test — 7 December 2026

One explicitly authorized SFW image completed using the existing Vela adapter: **Z-Image Turbo, 1024×1024, one output, text only, PRIVATE/STAGE_NONE**, with no upscale or optional enhancement. The adapter submitted one paid execution, polled that execution, and downloaded/decoded the original PNG through the guarded ingestion code. Output: 1024×1024, 1,526,208 bytes. Final provider usage was **1,605 milli-credits = 1.605 Voplica credits**, with no reversals; the account balance delta matched that charge.

This proves funded account admission and the real text-to-image submit → poll → download path for this model/settings. It does not verify other model families, reference-conditioned generation, Vela's end-user billing/queue path, or establish a guaranteed retail tariff from one sample. Only the isolated smoke process enabled submission; application configuration and general generation flags remain unchanged. The H3 check command also received a regression-tested catalogue-scope fix; its authenticated mode still uses only `dryRun: true`.

## Full catalogue benchmark — 7 December 2026

A subsequent authorized benchmark completed **all 17 Voplica variants: 11 images and 6 videos**, reusing the previous Turbo output and launching exactly 16 new executions. All results were downloaded; all images decoded and all six video streams passed full FFmpeg decoding. All 17 payment transactions reached `TX_CLOSED`; total final charges and the account balance delta matched exactly: **363.685 credits = $4.606677** using the owner's $19/1,500-credit subscription basis. New spend excluding Turbo was **362.080 credits = $4.586347**.

MiniMax H3 Image cost **$0.015795** at 1024×1024. MiniMax H3 and H3 Eros Max Beta7 videos cost **$0.172469** and **$0.157675**, respectively, for actual 1344×768, 5.175-second outputs. See the [complete benchmark](research/voplica-benchmark-2026-12-07.md) for all models, actual media dimensions, settlement evidence and limitations.

All tests were SFW and text-only. The existing adapter handled 11 image variants and both H3 videos. Four other video families used isolated verified recipes, not new production routes. Reference-conditioned inference, the end-user queue/token path and retail tariffs are still separate acceptance steps. No general generation flags or app configuration changed.

## Models and verified contract

The original H3 adapter was verified on 2026-11-21; the catalogue was refreshed through read-only `ListModels` / `GetModelVariant` metadata on **2026-11-30**. The checked-in [model registry](../frontend/app/entities/studio/voplicaCatalog.ts) contains all 16 public, verified, inference-enabled base image/video models returned by that query, plus the requested Eros variant. Audio is outside the studio's image/video scope. This is a dated catalogue snapshot, not a claim that every family enum or community checkpoint is ready to generate in Vela.

| Studio model | Provider variant | Supported inputs |
| --- | --- | --- |
| MiniMax H3 | `01M6MQG2J9ZF86MES4FJ4MR1DJ` | Text, image/character references, or start/end frames |
| H3 Eros Max · Beta7 | `01M765CW9DP2X9GD4MG8G54P2V` | Text and image/character references |

Beta7 is the exact user-selected variant of model `01M765C1GX68BXWVH35PQA1PBF`. It is a reference checkpoint. Voplica can route first/last-frame requests to the base H3 checkpoint, so Vela deliberately disallows frame slots on Beta7. Choose MiniMax H3 explicitly for that mode. Both variants were published and inference-enabled at verification time; the check command revalidates that information.

The initial controls are 720p, 5/10/15 seconds, one to four separate takes, and up to nine images. H3 uses a native 32-pixel dimension grid and fixed 24fps with frame counts congruent to 5 modulo 17. Actual requested dimensions are 1280×736, 736×1280, or 960×960, and frame counts 124/243/362. Duration/aspect labels are approximate. These are conservative Vela controls, not the provider's full maximum capabilities.

The image picker also lists **MiniMax H3 Image, Nano Banana 2.1, Nano Banana Pro, Krea 2, Qwen Image 2.1, Qwen Image 2512, Qwen Image Edit 2511, FLUX 3 Klein, FLUX 3 Klein Base, Z-Image Turbo and Z-Image Base**. Their adapter supports text-to-image and, where declared by the official family definition, up to six image references. Z-Image and Qwen Image 2512 are text-only in this reference-based UI; their separate inpainting paths are not implemented. Vela offers conservative 1K/2K sizes and one provider image per durable take. These payloads are contract-tested. Real text-only inference is now verified for all 11 image variants above. Reference-conditioned paths still need real inference checks.

**LTX 2.5, WAN 3.0, WAN 3.0 Prime and Seedance 2.5 via Voplica** appear with an explicit unavailable state. Their text-only duration, dimensions and output recipes passed the isolated paid benchmark above. These recipes still need integration and regression coverage in the production adapter; reference recipes remain unverified. H3's frame counts are not reused for them. LoRAs, audio/video references and optional enhancement controls are not exposed. Vela's public positioning remains SFW social video.

Every Voplica model still has **no retail quote**. A catalogue listing, an API credential and a prepared request serializer do not bypass the pricing gate. The API's workflow-level credit hint/reservation is not an input-dependent, guaranteed final quote. See the [catalogue research and readiness table](research/voplica-catalog-2026-11-30.md).

## Configure locally

1. Stop older workers, then apply migrations: `cd frontend && pnpm db:migrate`. Migration 006 adds resumable provider-upload state and upstream usage accounting; 007 adds the token ledger, frozen quotes and per-take settlement. Deploy matching application and worker versions before restoring admission.
2. Create a personal API key in [Voplica API keys](https://voplica.com/profile/api-keys). Save `VOPLICA_API_KEY` only in ignored `frontend/.env` with mode `0600`. Never use a `NUXT_PUBLIC_*` variable or paste the token into an issue, terminal command line, commit, or chat.
3. Run `pnpm voplica:check` to verify public workflow, schema and model IDs. This command requires no key.
4. Run `pnpm voplica:check --dry-run` to verify authenticated execution admission for both variants. It always sends `dryRun: true`, uses fresh idempotency keys, uploads no photos and cannot launch a paid generation. A successful dry-run does not certify image-conditioned inference, result download, or output quality.
5. Current public generation admission remains blocked until a verified Voplica tariff is implemented. After pricing calibration, account access and an agreed test spend are ready, both `VELA_GENERATION_ENABLED=true` and `VELA_VOPLICA_ENABLED=true` are required; restart the app and run `pnpm generation:worker` separately. Flags alone do not bypass the pricing gate. No worker is started implicitly by the web server.

API usage requires subscription, Anytime, or Earned credits. The free-credit balance shown in Voplica Studio cannot fund API inference. Voplica's runtime-based billing and initial reservation are not a guaranteed fixed cost per output. Vela therefore returns no quote and rejects new MiniMax submissions until representative runtime/cost measurements support a tariff; it does not substitute a Seedance rate. Never treat provider milli-credits as Vela tokens. The Vela token wallet and test checkout are implemented independently; real customer payment processing remains unconnected.

Local test purchases require `VELA_DEMO_PAYMENTS_ENABLED=true` and charge no money. Accounts with those purchases cannot submit to a real provider unless the separate development-only `VELA_ALLOW_DEMO_PROVIDER_SPEND=true` override is deliberately enabled; production always rejects such spending. That override does not bypass Voplica's missing-price gate. See [billing operations](backend-setup.md#tokens-and-test-checkout).

To stop new submissions, disable `VELA_VOPLICA_ENABLED` and restart the processes. With the key still configured, the worker continues polling accepted jobs, storing results, and cleaning uploads. Removing/revoking the key also stops those operations. Keep the worker running while draining jobs.

## Request and storage lifecycle

- Clerk verifies the user. Server-side ownership checks cover projects, reference assets, character versions, and copied results. The browser cannot choose a provider URL, API key, arbitrary workflow, or provider variant.
- Once pricing is available, admission saves the model/variant/workflow, settings, resolved prompt, ordered references, published character-version pins and frozen token quote in one transaction with canvas results and token/storage reservations. Edits after admission cannot change the submitted request. Per-model limits and spend eligibility are checked again on the server.
- Vela `@handle` mentions become provider references such as `@[ref1](reference:ref1)`; MiniMax H3 Image uses its documented `<Picture 1>` syntax instead. Character sheets use `IDENTITY_SHEET`; ordinary images use `IDENTITY_IMAGES`; frame slots use the corresponding start/end roles. Vela does not create or publish a separate Voplica character.
- Private source images are loaded from Vela storage, validated, and uploaded through `InitFileUpload → /storage/upload → FinalizeFileUpload`. Upload IDs, byte attempts and successful byte acknowledgements are checkpointed in PostgreSQL. Voplica can report zero uploaded bytes until finalization, so a stale status read must not overwrite confirmed progress. If a byte request has an uncertain outcome, the worker removes and recreates only that unsubmitted reference upload; earlier completed references remain. This may repeat file transfer, never paid inference. Each turn performs a bounded upload step; preparation expires one hour after it actually starts, rather than one hour after queue creation. Temporary source-storage read errors are retryable.
- Only completed uploads reach `ExecuteWorkflow`. The request explicitly uses `PRIVATE` visibility and `STAGE_NONE`, omits paid refinement, and leaves provider moderation/privacy defaults intact. Default privacy is not a contractual claim of zero retention or no training.
- Each take has a stable, server-derived idempotency key. The worker durably marks submission before sending the paid request. If its outcome is uncertain, the take becomes `unknown` and is not automatically submitted again. Upstream idempotency provides another guard; it does not replace local reconciliation.
- Voplica image jobs are asynchronous too: `startImage` saves the execution ID, then uses the same durable polling/ingestion lifecycle as video. GPU images use the verified `main` input and `refined.image_info.id` result; external image families use `data` and `data.inference_output.image.id`. No extra upscale or enhancement is requested. Upstream charged/reversed/net milli-credits and warning codes remain separate from Vela's token ledger. A polling transport error does not declare an old paid task failed or release its token/input reservations.
- Completed runs resolve a file ID through `GetFileInfo`. The signed URL is fetched without API credentials. HTTPS, public DNS resolution, pinned destination addresses, no redirects, bounded bytes/deadlines and actual media inspection protect ingestion. ModelArk's fixed-host policy remains separate.
- Original image/MP4 bytes are saved into Vela's private storage and served through authenticated, owner-scoped media routes. The immutable manifest must match the output's media kind and provider. Expired provider URLs are refreshed from the existing execution; storage retries never launch another generation.
- Once a take is done or definitively failed, its temporary reference uploads are deleted from Voplica with checkpointed cleanup. Unknown outcomes keep their uploads until reconciled. Provider-generated files/run records remain subject to provider retention; copying into Vela does not delete them automatically.

## Recovery and operational limits

A worker restart resumes queued uploads and running tasks. Expired submission leases become `unknown`; inspect the existing Voplica execution before any manual retry. Do not clear the unknown flag just to unblock a button. The UI blocks another generation from that generator while an uncertain one exists.

Deleting a local project cancels only queued/preparing work and releases its token holds. An already accepted paid request is drained and its output retired if it has no remaining canvas pins. Successful delivery spends reserved tokens once; confirmed failure releases them, while unknown outcomes retain the hold for reconciliation. Upload cleanup cannot overwrite a newer lease. A process dying between remote upload initialization and the first local checkpoint can still leave an orphan; inspect Voplica My Files during periodic operational cleanup. Automatic deletion of unrelated account files is intentionally absent.

This implementation is local development infrastructure. A public launch still needs verified MiniMax pricing, real payment collection, provider spending limits, worker hosting/monitoring, scheduled maintenance, backup/restore, and a real provider smoke test covering reference upload → inference → private MP4 retrieval. Never expose an enabled shared provider account to public signups without a spend policy. Stop every pre-billing/pre-Voplica worker before upgrading; older workers can ignore token settlement or dispatch a Voplica job through the wrong provider. Do not roll back over unfinished jobs without reconciliation.

## Evidence and sources

- Public `pnpm voplica:check` verifies the live workflow and both exact variants. Authenticated checks require the local key and eligible credits. Real synthetic 400×400 WebP (SIMPLE) and 1200×1600 PNG, 5,771,880 bytes (MULTIPART), were uploaded, finalized, read back byte-for-byte through the guarded downloader, and removed. This exposed and fixed stale provider upload counters. Real text-only video inference is now verified by the full catalogue benchmark above; reference-conditioned video inference remains untested.
- Contract tests cover private payloads, native dimensions, stable per-take idempotency, upload resume, status/output parsing, disabled paid submission and safe error handling.
- PostgreSQL tests cover admission limits, immutable Beta7 selection, upload checkpoints across restart, drain while disabled, storage retry without paid retry, cleanup and unknown outcomes.
- Download tests cover source-provider mismatch, credentials, redirects, private/mixed DNS responses, byte caps and existing ModelArk behavior.

Primary references: [API overview](https://docs.voplica.com/api/), [official definitions](https://github.com/voplica/api), [generation guide](https://docs.voplica.com/guides/generate/), [upload guide](https://docs.voplica.com/api/guides/upload/), [references](https://docs.voplica.com/api/concepts/references/), [selected Beta7 model](https://voplica.com/models/01M765C1GX68BXWVH35PQA1PBF/variant/01M765CW9DP2X9GD4MG8G54P2V).
