# Voplica costs in USD — 7 December 2026

The purchase basis supplied by the owner is **$19 for 1,500 credits**. A read-only billing check confirmed these are subscription credits, not permanent or earned credits. The nominal conversion is **$0.0126666667 per credit**, assuming the full included allowance is consumed. Unused monthly allowance increases the effective cost per completed output; this is not a new public Vela tariff.

## Measured generation

One SFW text-to-image execution through Vela's existing adapter completed on Z-Image Turbo: 1024×1024, one output, no references or additional upscale. The PNG was downloaded and decoded successfully. Final net provider charge was **1,605 milli-credits = 1.605 credits**. The before/after balance difference agreed with that charge.

`1.605 × $19 / 1,500 = $0.02033 per image`

| Scenario at exactly the observed cost | Amount |
| --- | ---: |
| One image | $0.02033 |
| 100 images | $2.033 |
| 1,000 images | $20.33 |
| Whole images within the original 1,500-credit allowance | 934 |

These are arithmetic projections of one measured request, not guaranteed per-image rates. Prompt, settings, references, model runtime and account privacy settings can change the bill. Monthly subscription cost is still $19 even if only a fraction of the allowance is used.

## Models present in Vela

| Model | Adapter state | Verified cost per generation |
| --- | --- | --- |
| Z-Image Turbo | Real text-only image run passed | $0.02033 for the measured 1K image |
| Z-Image Base | Image adapter implemented | Not measured |
| MiniMax H3 Image | Image adapter implemented | Not measured |
| Nano Banana 2.1 | Image adapter implemented | Not measured |
| Nano Banana Pro | Image adapter implemented | Not measured |
| Krea 2 | Image adapter implemented | Not measured |
| Qwen Image 2.1 | Image adapter implemented | Not measured |
| Qwen Image 2512 | Image adapter implemented | Not measured |
| Qwen Image Edit 2511 | Image adapter implemented | Not measured |
| FLUX 3 Klein | Image adapter implemented | Not measured |
| FLUX 3 Klein Base | Image adapter implemented | Not measured |
| MiniMax H3 | Video adapter implemented | Not measured |
| H3 Eros Max · Beta7 | Video adapter implemented | Not measured |
| LTX 2.5 | Catalog only; recipe unavailable | Not measured |
| WAN 3.0 | Catalog only; recipe unavailable | Not measured |
| WAN 3.0 Prime | Catalog only; recipe unavailable | Not measured |
| Seedance 2.5 through Voplica | Catalog only; recipe unavailable | Not measured |

“Implemented” does not mean the model passed paid inference or has an enabled retail price. All Voplica retail quotes still fail closed until a settings-specific price policy is established. The one-off smoke enabled only its own process; app configuration was not changed. See the [model registry](../../frontend/app/entities/studio/voplicaCatalog.ts) and [adapter evidence](../voplica-setup.md).

## Why the other prices are not fixed yet

The current official [billing documentation](https://docs.voplica.com/billing/) meters hosted models by compute time and data input/output, and third-party models by the upstream bill. Trusted isolated processing adds 10% and can inherit the account setting. The workflow's initial reservation is not a maximum charge. A dry-run validates admission; it is not a per-output price quotation.

The official [workflow definition](https://github.com/voplica/api/blob/main/proto/voplica/types/workflow/workflow_definition.proto) identifies `credits_pricing_hint_milli` as an informational average; the actual charge is finalized after execution. Do not apply a generic image/video workflow hint as a fixed price to every model. A funded benchmark of representative settings is still needed for the remaining models. No additional paid generations were performed for this cost analysis.

## Illustration of the previously requested markup

Using only the measured $0.02033 provider cost:

| Markup on provider cost | Calculated retail | Whole Vela tokens at $0.001/token |
| --- | ---: | ---: |
| 70% | $0.034561 | 35 |
| 75% | $0.0355775 | 36 |
| 80% | $0.036594 | 37 |

This is an illustration, not an activated tariff. It excludes storage, payment processing, unused subscription allowance, support and taxes. A 75% markup produces about 42.86% gross margin before those costs and token rounding.

BytePlus Seedream/Seedance routes use a separate provider account and USD pricing. The Voplica subscription balance does not pay for those calls.
