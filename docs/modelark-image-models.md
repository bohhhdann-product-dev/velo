# ModelArk image models

Vela supports three image models through the existing private-media worker. Every output is a separate durable take and provider request. The default remains Seedream 5 Pro; existing drafts and accepted jobs keep their model.

| Vela model | Provider model | Vela image references | Provider output cost, 1K / 2K | Provider input-image cost |
| --- | --- | --- | --- | --- |
| Seedream 5 Pro | `dola-seedream-5-0-pro-260628` | 6 | $0.045 / $0.090 | First free, then $0.003 each |
| Seedream 5.5 | `dola-seedream-5-5-261028` | 10 | $0.020 / $0.035 | $0.008 each |
| Seedream 5 Flash | `dola-seedream-5-0-flash-260915` | 10 | $0.018 / $0.018 | Free |

These provider costs are converted using Vela's existing 75% markup, token rounding, and account discount. The quote includes every supplied reference and output. Pricing version `2026-11-25-v1` adds 5.5 without changing existing model prices. Accepted quotes remain frozen. Prices were checked against the official [pricing document](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/model-pricing.md) on 2026-11-25.

All three use PNG output, 1K/2K, and square/wide/tall formats. Their explicit pixel sizes fit the documented size and billing tiers. Vela retains its existing six-reference Pro limit; the provider supports up to ten. The provider also offers 1.5K, layer decomposition, and other options that this image-generation flow does not expose. See the [image API](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/image-generation-api.md) and [model list](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/model-list.md).

`ARK_IMAGE_MODEL` remains the Pro override. Optional per-model overrides are `ARK_SEEDREAM_5_PRO_MODEL`, `ARK_SEEDREAM_5_5_MODEL`, and `ARK_SEEDREAM_5_FLASH_MODEL`; the explicit Pro setting takes precedence over the legacy setting. Omit them to use the public IDs above. An empty or invalid override disables only that model. Use an account endpoint only after confirming that its family and pricing match the selected model.

Generation remains disabled by default through `VELA_GENERATION_ENABLED`. Run `pnpm modelark:check` and `pnpm modelark:check-account` to inspect catalog visibility and activation without generating images. Fixtures verify admission, request routing, output ingestion, and token settlement; they do not certify real output quality or paid inference. See [account and worker setup](modelark-setup.md).
