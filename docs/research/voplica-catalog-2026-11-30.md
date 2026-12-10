# Voplica catalogue and adapter readiness

Verified 30 November 2026 using the official API definitions and read-only catalogue/schema metadata. No inference, upload, purchase, new credential or provider-setting change was performed in this research. Raw account responses are not checked in.

## What the provider offers

The current OpenAPI description is version 1.13.0. Its model-family enum has 28 concrete families across image, video and music; that enum is a protocol vocabulary, not a list of models available to this account. The public, published, verified, inference-enabled **base-model** catalogue returned 17 entries with pagination exhausted: 11 image, 5 video and 1 music. Vela exposes the 16 image/video base entries plus the already requested H3 Eros Max Beta7 variant. It does not silently add community checkpoints, LoRAs or music to the studio.

`ListModels` can filter by output type, checkpoint/base model, publication state and verified/inference-enabled variants. `GetModelVariant` supplies the selected variant and family. A future catalogue refresh must preserve these eligibility checks and validate an adapter recipe before enabling submission; do not accept arbitrary workflow or variant IDs from the browser.

Primary sources: [API overview](https://docs.voplica.com/api/), [official API definitions](https://github.com/voplica/api), [generation guide](https://docs.voplica.com/api/guides/generate/), [reference semantics](https://docs.voplica.com/api/concepts/references/). Exact public variant/workflow IDs are in the [typed registry](../../frontend/app/entities/studio/voplicaCatalog.ts).

## What is implemented

| Models | Vela request support | Remaining gate |
| --- | --- | --- |
| MiniMax H3 Image; Krea 2; Qwen Image 2.1; Qwen Image Edit 2511; FLUX 3 Klein / Base | GPU image workflow, text or reference-conditioned images | Verified tariff and real inference acceptance |
| Z-Image Turbo / Base; Qwen Image 2512 | GPU image workflow, text-to-image | Verified tariff and real inference acceptance; inpainting is outside this UI |
| Nano Banana Pro / 2.1 | External image workflow, text or reference-conditioned images | Verified tariff and real inference acceptance |
| MiniMax H3; H3 Eros Max Beta7 | Existing H3 video adapter; Beta7 remains reference-only | Verified tariff and real inference acceptance |
| LTX 2.5; WAN 3.0 / Prime; Seedance 2.5 via Voplica | Listed, explicitly unavailable | Per-family video dimensions, duration/frame, reference and output recipes, then pricing and inference acceptance |

Image families with `reference_images: true` expose a conservative Vela maximum of six references, not a claim about each provider's full upper limit. The other three image families expose zero reference slots. Official family definitions explicitly include text-to-image for Qwen Image Edit 2511. Text-only use is therefore not inferred from its display name. The available Vela sizes are 1K/2K with square, wide and portrait dimensions on a 32-pixel grid. The generic input schema accepts width/height, but real per-family quality and dimension acceptance still need a funded smoke test. MiniMax H3 Image's documented internal generation can be larger than its delivered image; a smaller output does not prove proportionately lower provider cost.

Each Voplica image take submits one image, even when the Vela generator requests several outputs. The take has its own stable idempotency key and token hold. GPU requests use the `main` envelope; external image requests use `data`. Optional upscale/enhancement inputs are omitted. GPU workflow metadata explicitly provides a direct refinement path when `upscale_size` is absent, with enhancements defaulting to false. The final GPU image file is read from `refined.image_info.id`; external images use `data.inference_output.image.id`.

The worker now supports asynchronous image submission, persists the provider task ID, polls it and ingests the result through the existing guarded downloader. A submission with an unknown outcome is not automatically resubmitted. An expired output URL is refreshed from the same execution; ingestion retries do not spend on another generation. Image output MIME, single-file partition, byte cap, model/workflow identity and media kind are validated before private owner-scoped storage.

## Pricing is deliberately unresolved

The current public API has no verified pre-execution, input-dependent quote endpoint. Workflow metadata contains an initial reservation and a credit hint; execution metadata contains actual charged/reversed/net milli-credits after processing. A hint or reservation is not a fixed retail price for all models, resolutions, references or runtimes.

Consequently, `quoteGeneration` returns `null` for **every** Voplica model. Server admission returns `pricing_unavailable` without reserving tokens or dispatching work. The catalogue and model picker must display this state, never zero tokens or an unrelated Seedance price. Existing BytePlus Seedance prices continue to belong to the BytePlus route; the separately named Voplica entry does not inherit them.

To enable selling these generations, obtain a binding per-model rate/quote mechanism or calibrate bounded representative workloads with an agreed spend limit. Freeze the resulting retail quote at Vela admission, include reference/quality/output effects, retain actual provider usage separately and define overrun responsibility. No such commercial rate was obtained in this task.

## Validation performed

- Unit contract tests cover all catalogue entries, exact workflow/envelope selection, one image per take, supported reference roles/counts, immutable IDs, private publication settings, unknown-outcome handling and image/video output separation.
- Isolated PostgreSQL tests exercise two concurrent image takes through submission/polling/ingestion, hold-to-spend settlement, owner isolation, drain after admission is disabled and an ambiguous submission retaining its hold without a second paid call.
- Existing H3 worker and ModelArk catalogue regressions pass. All provider transport in these tests is synthetic; the real account and main application database are untouched.

This establishes the local integration contract and durable lifecycle. It does not establish model quality, successful paid execution, final tariffs or provider account entitlements at launch.
