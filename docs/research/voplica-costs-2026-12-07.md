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

## Completed catalogue benchmark

After the first Turbo test, the owner authorized one SFW generation per Voplica model. **All 17 catalogue variants passed:** 11 images and 6 videos, reusing the already completed Turbo result. Every payment transaction is closed and reconciled to the account balance.

- 16 newly submitted outputs: **362.080 credits / $4.586347**.
- All 17 outputs including Turbo: **363.685 credits / $4.606677**.
- Remaining subscription balance: **1,136.315 credits**, nominally $14.393323.
- MiniMax H3 Image: **$0.015795** for 1024×1024.
- MiniMax H3 video: **$0.172469** for 1344×768, 5.175 seconds.
- H3 Eros Max Beta7 video: **$0.157675** for 1344×768, 5.175 seconds.

See the [complete measured table and methodology](voplica-benchmark-2026-12-07.md) and [CSV](voplica-benchmark-2026-12-07.csv). These are provider costs, not Vela retail prices.

The 11 image families and both H3 variants were tested through the existing adapter. LTX 2.5, WAN 3.0, WAN 3.0 Prime and Seedance 2.5 used isolated verified provider recipes; those four production adapter routes remain unimplemented. All Voplica retail quotes still fail closed until a settings-specific price policy is established. The benchmark enabled only its own processes; app configuration was not changed. See the [model registry](../../frontend/app/entities/studio/voplicaCatalog.ts) and [adapter evidence](../voplica-setup.md).

## Why these measurements are not fixed tariffs

The current official [billing documentation](https://docs.voplica.com/billing/) meters hosted models by compute time and data input/output, and third-party models by the upstream bill. Trusted isolated processing adds 10% and can inherit the account setting. These runs reported no separate sensitive surcharge; the closed transaction total already includes applicable charges. The workflow's initial reservation is not a maximum charge. A dry-run validates admission; it is not a per-output price quotation.

The official [workflow definition](https://github.com/voplica/api/blob/main/proto/voplica/types/workflow/workflow_definition.proto) identifies `credits_pricing_hint_milli` as an informational average; the actual charge is finalized after execution. Do not apply a generic image/video workflow hint as a fixed price to every model. One measured request per model does not establish runtime variance or costs for references and other settings.

## Illustration of the previously requested markup

Using only the measured $0.02033 provider cost:

| Markup on provider cost | Calculated retail | Whole Vela tokens at $0.001/token |
| --- | ---: | ---: |
| 70% | $0.034561 | 35 |
| 75% | $0.0355775 | 36 |
| 80% | $0.036594 | 37 |

This is an illustration, not an activated tariff. It excludes storage, payment processing, unused subscription allowance, support and taxes. A 75% markup produces about 42.86% gross margin before those costs and token rounding.

BytePlus Seedream/Seedance routes use a separate provider account and USD pricing. The Voplica subscription balance does not pay for those calls.
