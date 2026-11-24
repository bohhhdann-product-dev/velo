# BytePlus ModelArk: enabling generation

Vela uses the existing Clerk identity, PostgreSQL and private media storage. A separate Node worker reads durable jobs from PostgreSQL. No Encore, Redis or public media bucket is required.

Generation remains disabled by default. Project editing, uploads, character sheets, favorites and downloads work without a provider key. The live workspace uses versioned token prices and does not simulate successful generations. A development-only checkout can test buying tokens without charging money; real payment collection is not connected.

## Connect the account

1. In BytePlus ModelArk, select AP (`ap-southeast-1`), activate the intended image/video models, and confirm billing and account limits. An API key alone does not activate models or fund the account.
2. Create a server API key. Put it directly in the ignored `frontend/.env` for local development, or in the hosting secret manager for deployment. Do not send it in a prompt, commit it, or use a `NUXT_PUBLIC_*` variable.
3. Use the tested model configuration below. An `ep-…` endpoint is supported only when it is configured for the corresponding model family and capabilities. Other models need an explicit adapter/capability update.
4. Run `pnpm modelark:check` from `frontend/`. It uses only authenticated GET requests to the model catalog and each configured video's task list. It prints visibility and HTTP status, never keys, prompts, task IDs or output URLs. Success proves read access; model activation, balance and paid inference still need verification in the console or a paid acceptance test.
5. Stop older workers, apply all migrations through `008_admin_accounts.sql`, and deploy matching app/worker versions before enabling admission. Enabling generation authorizes paid provider requests when users press Generate. Keep it disabled until account access, current pricing and limits have been reviewed.

### Check activation and the asset library

Keep BytePlus `ARK_ACCESS_KEY_ID` and `ARK_SECRET_ACCESS_KEY` in the same server-only environment. They are separate from `ARK_API_KEY` (inference) and AWS storage credentials. Run `pnpm modelark:check-account`: signed read actions report activation, inference status, overdue/limited flags and access to AIGC/real-person group listings in the `default` project. Only read actions are allowed by this client. The command does not activate services, create groups, upload images or start a paid generation. No keys, group identities, portrait URLs or raw provider messages are printed.

The control-plane client uses the fixed `ark.ap-southeast-1.byteplusapi.com` host, `ap-southeast-1` region, `ark` service, version `2024-01-01` and HMAC-SHA256 signing. It rejects redirects and unsupported actions, uses a 15-second timeout and makes no automatic retries. A successful library list proves read permission only; it does not establish creation rights or a verified person's identity.

```dotenv
VELA_GENERATION_ENABLED=true
ARK_API_KEY=<server secret>
ARK_BASE_URL=https://ark.ap-southeast.bytepluses.com/api/v3
ARK_IMAGE_MODEL=dola-seedream-5-0-pro-260628
ARK_VIDEO_MODEL=dreamina-seedance-2-5-260628
```

The following video models are supported. All use 480p/720p, audio enabled, and image references or first/last frames. Video/audio inputs and 1080p/4K are not exposed in Vela yet.

| Studio model | Provider ID | Seconds | Image references | Optional override |
| --- | --- | --- | --- | --- |
| Seedance 2.5 | `dreamina-seedance-2-5-260628` | 4–30 | 15 | `ARK_SEEDANCE_2_5_MODEL` |
| Seedance 2.5 Flash | `dreamina-seedance-2-5-flash-261115` | 4–30 | 10 | `ARK_SEEDANCE_2_5_FLASH_MODEL` |
| Seedance 2.0 | `dreamina-seedance-2-0-260128` | 4–15 | 9 | `ARK_SEEDANCE_2_0_MODEL` |
| Seedance 2.0 Fast | `dreamina-seedance-2-0-fast-260128` | 4–15 | 9 | `ARK_SEEDANCE_2_0_FAST_MODEL` |
| Seedance 2.0 Mini | `dreamina-seedance-2-0-mini-260615` | 4–15 | 9 | `ARK_SEEDANCE_2_0_MINI_MODEL` |

Omitting an override uses the public ID above. An explicitly empty or invalid override disables only that model. `ARK_VIDEO_MODEL` remains the fallback for **2.5 only**; `ARK_SEEDANCE_2_5_MODEL` takes precedence when present. Use your own account's `ep-*` only after verifying its family and tariff match the selected model. Seedream 5 Pro retains `ARK_IMAGE_MODEL`. No private endpoint IDs from another product are required.

Every accepted job stores its selected provider ID and quoted price. Later configuration changes do not route queued 2.0 work to 2.5 or change an accepted quote. The adapter omits the 2.5-only `output_format` and `omni_reference_task_type` fields for the 2.0 family. Disabling a model prevents new submissions; accepted provider tasks can still be polled with the configured key.

From `frontend/`, using the same database and storage configuration for the app and worker:

```sh
pnpm db:migrate
pnpm dev --host 127.0.0.1 --port 3457
# A separate terminal / supervised process:
pnpm generation:worker
```

`pnpm generation:worker --once` processes one eligible unit of work and exits. A video generally requires subsequent runs for polling and ingestion. With credentials configured, the worker can drain already accepted jobs even while new generation is disabled. It exits with an error if no provider credentials are configured. Setting a key does not start a worker; queued jobs need the separate process. Production must supervise both processes and retain their database/storage across restarts.

## What happens after Generate

The app first saves the canvas. One idempotent request records an immutable prompt/settings/reference manifest and token quote, reserves the account's tokens and appends output nodes atomically. Each output is a separate durable take; selecting four outputs reserves four prices and can cause four paid submissions. Insufficient tokens reject the whole batch. Quotes requested from the saved generator remain available while provider generation is paused.

The worker prepares private references as bounded image data, then records its submission marker before calling ModelArk. Image generation is synchronous; video creation returns a task ID that is saved before polling. Vela stores completed files in its own private storage before marking a take complete. Image originals and MP4 bytes remain intact; previews are separate. Authenticated video delivery supports byte ranges.

Admission also reserves a media slot and the maximum allowed output size for every take (37 MiB per image, 232 MiB per video including its poster). Uploads and sheet composition respect these storage reservations. Successful delivery spends the token hold and consumes the storage reservation atomically; confirmed failure or cancellation of unsubmitted work releases both. Unconfirmed paid submissions retain their holds until reconciled. Per-account tokens do not replace provider-wide financial limits: configure spending limits in BytePlus separately.

Concurrent workers claim jobs using database leases. A lost paid POST response or an expired submission lease becomes an **unconfirmed** outcome. It is never automatically submitted again. Check the ModelArk task/request history before resolving such a case; Vela does not yet expose a manual reconciliation screen. A storage retry repeats only the download/save, not the paid generation. Provider output URLs are temporary; ingestion retries stop after the retention window.

Live settings expose Seedream 5 Pro and the Seedance models above, three aspect ratios, supported quality levels and video duration. Character sheets work as image references. Frame-guided video uses the provider's adaptive aspect ratio. The token ledger is implemented; real customer payment processing is not. Retail quotes apply a 75% markup to the configured provider-cost estimate and round up to whole tokens. Seedream 5 Pro charges for references after the first; still-image references do not carry a blanket Seedance surcharge. Output count multiplies the per-take charge. Actual provider video usage may differ from the estimate, and is not a license to add an undisclosed customer debit.

Pricing version `2026-11-23-v2` uses published family-specific 480p dimensions: wide/tall 2.0 is 864×496 (10,044 provider tokens/second), 2.5 is 854×480 (9,607.5); square is 640×640 (9,600). The three 720p formats use 21,600 tokens/second. Rates per million output tokens are $10.70 for 2.5, $7 for Flash/2.0, $5.60 for Fast, $3.50 for Mini. These are estimates for no video input, including still-image references. Adaptive frame ratios may differ. Existing accepted quotes retain their original version and price.

For test checkout setup and the separate guard against spending provider money with test-funded accounts, see [tokens and test checkout](backend-setup.md#tokens-and-test-checkout). Production rejects test-funded provider submissions even if the development override is set.

## Real people in videos

Local face/body approval means that the user reviewed their photos. It is **not** BytePlus identity authorization.

The current Seedance 2.x real-person flow requires authorized portrait assets, with provider verification/access. Arbitrary uploaded face photos and local character sheets do not supply an authorized `asset://` reference. Vela therefore blocks character-to-video generation on Seedance and offers **Use in image**. The separate [Voplica MiniMax integration](voplica-setup.md) accepts character-sheet references and can offer **Use in video** when configured. Ordinary landscape/object references remain available for video; Vela does not classify whether an arbitrary upload contains a person.

The portrait authorization flow is a separate integration: confirm access in the BytePlus account, choose the documented verification method, then implement storage of the authorized provider asset identity and its lifecycle. Asset management uses signed control-plane requests with a separate BytePlus Access Key / Secret Key; the inference Bearer key cannot substitute for these. Real-person entitlement must belong to Vela's account. It cannot honestly be reduced to adding the generation API key.

For real photos, the documented flow is `CreateVisualValidateSession` → the person completes BytePlus H5 verification → server-side `GetVisualValidateResult` → a `LivenessFace` group. The callback alone must never count as proof. Only then can that person's images be registered, polled until `Active`, and used as `asset://` references. `CreateAssetGroup` creates **AIGC** groups for virtual portraits; it is not a substitute for real-person verification. A signed, temporary HTTPS URL to an owned image is needed for upload; a private localhost URL or base64 data is not supported by CreateAsset. These registration and verification mutations are not implemented by the read-only account client.

The current rights guide lists a **free Advanced Creation Rights Entry** tier with Asset API access and small quotas; a paid enterprise tier is not automatically necessary. Basic Free and Advanced Entry have different API access. Check the actual account's Advanced Creation Rights and required organization verification/terms in the console. Do not infer these from AK/SK validity, or activate/purchase a tier automatically. No public read-only entitlement endpoint was verified.

## First paid acceptance, after connection

Use one small image output, then one short video with a non-portrait reference. Verify the result in ModelArk, Vela's private storage, reload, playback, source download and account isolation. Confirm actual charges in BytePlus. Do not use a second Generate click to investigate an unconfirmed request.

Before inviting external users, complete the deployment/backups/account-deletion requirements in [backend-setup.md](backend-setup.md). The pre-key tests use provider fixtures; they do not certify an account's model access, moderation decisions, real latency, output quality or billing.

## Sound and frame inputs

Seedance 2.5, 2.5 Flash, 2.0, 2.0 Fast and 2.0 Mini expose Sound on/off. The choice is saved in the generator and frozen in each generation. Older drafts without this field retain audio on. Switching to a provider without an audio parameter uses that provider's default; manually submitted unsupported sound choices fail validation. Image generators and Voplica do not expose the switch. Sound does not change Vela's current fixed retail quote.

A start image, optionally with an end image, and no ordinary references uses exact `first_frame`/`last_frame` roles and an adaptive aspect ratio. With ordinary references, or with an end image alone, Seedance receives reference images plus approximate frame guidance. Those controls say that the result starts or ends close to the image; the selected output ratio remains available. Unique images count toward the model's reference limit, including both frames. The same image in both frame slots occupies one reference slot in approximate mode. Input ordering and prompt image numbers are frozen together. Voplica keeps its separate frame/reference restrictions.

This behavior follows the [video creation API](https://docs.byteplus.com/en/docs/ModelArk/create-video-generation-task-api), [Seedance 2.0 family guide](https://docs.byteplus.com/en/docs/ModelArk/seedance-2-0), and [Seedance 2.5 prompt guide](https://docs.byteplus.com/en/docs/modelark/seedance-2-5-prompt-guide), checked 2026-11-24. Automated tests cover payloads, persistence, limits and controls; visual similarity of approximate frame guidance has not been tested with paid generation.

## Official references checked 2026-11-23

- [Image generation API](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/image-generation-api.md)
- [Video creation API](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/create-video-generation-task-api.md)
- [Video task retrieval](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/get-video-generation-task-api.md)
- [Model list](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/model-list.md)
- [Read-only model catalog API](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/models-api.md)
- [Read-only video task list](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/list-video-generation-tasks-api.md)
- [Model activation status](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/list-model-activations-api.md)
- [List asset groups](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/list-asset-groups-api.md)
- [Real-human library and verification](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/guide-preview)
- [Asset library creation rights](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/seedance-2-0-purchase-guide.md)
- [Model pricing](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/model-pricing)
- [Seedance portrait asset guide](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/seedance-portrait-asset-guide)
- [Upload real-person portrait assets](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/upload-real-person-portrait-assets)
- [Official generated-content download domains](https://docs.byteplus.com/en/docs/iga/accelerate_downloads_of_ai_generated_content_en-us)
