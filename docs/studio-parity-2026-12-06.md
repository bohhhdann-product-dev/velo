# Studio comparison, 22 November–6 December 2026

The review queried all 77 DreamStory pull requests updated during the period, then inspected the merged Studio and Library changes and their dependencies. Open work (#763) was not treated as shipped behavior. The unrelated backup workflow (#749) was checked despite its ambiguous title. Vela implementations use Vela's own data model, APIs, design tokens and EN/UK copy; private source code, stock photographs and preset libraries were not copied.

## Comparison map

| Upstream changes | Vela treatment |
| --- | --- |
| #788, #789: improve an existing video's soundtrack | New private audio job, price quote, durable reservation and submission marker, original/saved versions, explicit version selection and a finished-video action. FFmpeg copies the picture stream. A lost paid response becomes unknown and is never submitted again automatically. |
| #721, #724: a character's voice | Private normalized voice upload, playback, replacement and removal. Generation admission pins the selected audio asset; changing a character later cannot change an accepted job. Supported Seedance requests can receive the pinned samples. Existing portrait authorization requirements still apply. |
| #774: prompt copy | Copy the full underlying prompt in both compact and expanded editors, including character handles; clipboard failures retain the draft and show feedback. |
| #783: one card per reference/character | Reuse durable asset/kind/version identities on placement, paste and board restoration, preserving existing titles, groups and connections. |
| #782: continuation from reference cards | Image and character guidance retain their supported continuation paths; video references continue through a video generator. Unsupported frame/model combinations are rejected on the server. |
| #767: video previews | Muted inline preview on hover/focus, stopped on exit and unmount; the original private video is used instead of pretending its poster is a video reference. |
| #776: film direction | An optional genre, era, pace, camera, lens, aperture, lighting, color and movement builder inserts readable instructions into the existing prompt. No hidden provider parameters or copied photographs. |
| #778, #781: scenes separate from references | Ordered selection from the user's own Library; image/video filters and shared input limits. Scene connections are distinct metadata and can be changed in one undoable action. This does not claim DreamStory's curated pose catalog. |
| #770, #780: refused references and useful errors | Clear moderation/reference refusal states plus a report tied to the frozen generation manifest. Reports are owner checked, deduplicated and available to the administrator API. Network failures and uncertain submissions cannot be reported as moderation. |
| #735, #736, #737: character sheet editing and model choice | Keep the published character available while editing. Edit its sheet through Vela's existing priced image generator, then explicitly apply an eligible finished image as a new immutable character version. Existing canvas versions remain pinned. |
| #765, #766, #769: Library filtering and media reuse | Image/video filtering and search; stable private asset URLs with authenticated ETag revalidation. A browser cache cannot bypass account blocking, ownership or deletion. |
| #728: video sound | Existing persisted/provider sound behavior retained. The old Sound on control remains removed, as requested for Vela. Soundtrack editing is a separate result action. |
| #729, #730 | Uploaded face/body photos already build Vela's sheet; previously implemented character results and exact reference/version reuse are retained and regression checked. |
| #731, #732, #733, #745 | Existing prompt clear/undo, immutable crop/resize copies, mixed frames, grouped takes, pinned connections and wheel behavior are retained. |
| #775, #768, #792 | Vela already has no publicly usable trial switch, Hide faces control or Chat Video button; no DreamStory internal role or fan-chat surface was added. |
| #752, #761 | Vela retains its own Library and account content policy. DreamStory's proprietary preset collections, gender shelves and editorial catalog were not imported. |
| #759, #760 | Admin-managed masked copies depend on DreamStory's own preset/asset-registration subsystem; this workflow is not exposed in Vela. |
| #725, #786 | Asset registration and its retry state machine require the separate portrait/provenance lifecycle described in `modelark-identity-readiness.md`. Transport errors remain distinct from a provider refusal; no bypass of verification was added. |
| #754 | Four-candidate AI casting is a different character-creation mode. Vela keeps its agreed real-photo face/body flow; users can generate alternatives in Studio, but this pass does not claim a casting wizard. |
| #771, #779 | Outfit sheets/tags were merged behind DreamStory's prototype gate. They were not treated as generally available functionality or enabled as unfinished controls in Vela. |
| #726 | A timeline editor with server-side concatenation/export is a separate product surface absent from Vela. Soundtrack replacement does not imply timeline/export support. |
| #734, #738 | Producer-drama review, fan profiles and production access rules belong to DreamStory's publishing product, not Vela's generation canvas. |
| #757, #772, #773 | Test infrastructure fixes are not copied across incompatible runtimes. Vela uses its own mounted Vue, lifecycle and isolated PostgreSQL checks. |

## Provider readiness

Local file uploads, private playback, canvas editing, reports and character version operations do not call a generation provider. Paid generation and audio processing remain governed by explicit server enablement, an active account, legal acceptance, ownership, wallet checks and a worker.

Seed Audio 1.5 reference-to-audio with video costs $0.90 per minute at the provider. The Vela quote applies its existing 75% markup and one-token unit of $0.001. For example, a four-second soundtrack quote is 105 tokens. Provider billed duration is retained separately; this is not a promise about output quality. [BytePlus pricing](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/model-pricing.md).

BytePlus video inputs require a remotely readable video URL or an authorized asset URI. Vela uses short-lived signed reads from its private S3 storage; a localhost URL is never sent. Vela currently limits reference videos to three files, 2–15 seconds each, at most 15 seconds combined and 50 MB per upload. These are conservative product limits. MP4/MOV files are inspected by FFprobe and prepared without network-enabled decoders. [Video input contract](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/create-video-generation-task-api.md).

Video-input billing uses a different rate and includes input duration. BytePlus also specifies a minimum-token table. That external table could not be fetched during this review, so Vela requires verified minimums in `ARK_VIDEO_INPUT_MINIMUM_TOKENS` before quoting a live video-reference job. Keys have the form `modelId:quality:aspect:outputSeconds` and values are positive integer minimum tokens. Missing settings produce `video_pricing_unavailable`, never an image-only price. [Billing formula and minimum table links](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/model-pricing.md).

## Verification

The integrated server suite passed 173 tests with zero failures and zero skips on a dedicated loopback PostgreSQL instance, using disposable schemas. Mounted Studio/character/audio, live-store, locale and preference checks passed, as did Nuxt typecheck and a production build. The audio-dialog regression is part of `test:studio`, so the existing CI workflow includes it.

A standalone copy of `.output`, outside the repository and its `node_modules`, booted successfully. Anonymous generation/audio endpoints returned 401 rather than a missing-native-package error. Missing media executables return sanitized 503 responses on both voice and video upload paths, including post-conversion inspection. Native media tools are resolved lazily; a deployed server/worker must install FFmpeg and FFprobe or set explicit paths. The artifact does not bundle those executables.

Review additionally fixed stale-price recovery without automatic paid retry, server-side media MIME checks, report resolution/reopen serialization, video-quote refresh after save/tariff changes, immutable published character handling and fair servicing of both worker queues. Tests cover ownership, exact retries, reservation/refund behavior, account blocking/deletion and uncertain provider responses.

Native visual acceptance could not be completed: both Chrome and Safari bindings return `cgWindowNotFound`, and browser inventory reports that the browser access host is unavailable. Mounted tests and HTTP checks do not replace that final visual/pointer check. No paid generation, real-person verification, new legal acceptance, public push or deployment was performed.

The existing local app uses private filesystem storage. Paid soundtrack jobs and video-reference generation are deliberately unavailable until private S3 delivery, verified video-input minimum pricing where relevant, and explicit provider enablement are configured. Uploading voice/video files, editing the canvas and selecting saved character versions do not require paid inference. See [audio operations](integrations/studio-audio.md) for configuration and recovery.
