# Studio audio and character voices

Implemented after reviewing the Studio audio and voice changes merged from 22 November through 6 December 2026. Vela uses its own Nuxt/PostgreSQL services, wallet and private media storage. No DreamStory code, prompt skill package, proprietary samples or account data was copied.

## User flow

A finished video take opens **Improve audio**. The original prompt is preserved in an editable audio script; the user sees the fixed token price before submitting. The worker creates a new soundtrack with Seed Audio 1.5, copies the original compressed video packets unchanged, and saves a new private MP4. Original and completed versions remain selectable. Changing the selected version while processing prevents the worker from overriding that choice.

The editor accepts up to 9,300 characters, reserving room for six character voice labels and the provider instruction for a clip without dialogue. Quoted lines and explicit speech followed by a colon are preserved; a script without spoken words explicitly asks for no dialogue or narration. The hint and actionable speech/moderation failures are available in English and Ukrainian. No second paid attempt starts automatically.

A take can hold ten completed or active audio improvements. Failed attempts do not use a version slot. Older completed versions remain visible even after many failures; the original and saved versions stay selectable at the limit. Replaying an accepted request still returns that request, including scripts accepted before the shorter editor limit.

A saved character can have one private voice sample. WAV, MP3, M4A, Ogg and WebM uploads are bounded to 10 MiB, decoded with a named demuxer, normalized to mono 16 kHz PCM WAV and trimmed to the first ten seconds. At least two seconds are required. Replacement never changes a voice already pinned to a generation or an accepted audio edit. Improve audio resolves the characters’ current voices when that edit is submitted, including for older Voplica/H3 takes; each audio job freezes its own references. H3 itself is never sent unsupported audio inputs. Removing a voice removes its character assignment; a version needed by a saved take remains private until the generation is retired. The existing explicit media cleanup job retires and purges unused audio with the same retention window as other media.

The earlier **Sound on** toggle stays removed. Compatible video generation uses its established sound default; character voice inputs are sent only to a supported Seedance reference-mode request. Exact start/end frames and providers without audio-reference support do not receive voices.

## Provider contract and pricing

Official sources reviewed on 6 December 2026:

- [Audio generation API](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/generate-audio-api.md)
- [Model pricing](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/model-pricing.md)

`POST /api/v3/contents/generations` is synchronous. The model is `dola-seed-audio-1-5-261128` or an explicitly configured `ep-*` endpoint. The request contains text, one private signed reference-video URL and up to six normalized voice references. Only WAV output is accepted. Provider output downloads use Vela's existing exact-origin, DNS-pinned, bounded downloader, with no redirects.

The reference video is a temporary **muted** copy, so a soundtrack being replaced never becomes an audio input. FFmpeg copies video packets unchanged and drops audio tracks. The original is never overwritten, and failed preparation never falls back to sending it. After a provider answer, refusal or connection failure, the worker removes the copy. Failed deletion or process termination leaves an unreferenced private object for the existing `media:cleanup` orphan sweep after 24 hours; production must schedule that explicit maintenance job. The signed link expires after ten minutes. Input ownership and spending policy are checked again immediately before submission.

Multimodal reference-to-audio **with video** costs **$0.90 per generated minute**. Vela quotes a fixed retail price based on the measured source duration, with 75% markup, one token worth $0.001, rounding up to whole tokens and applying the account discount. Examples before discount: four seconds = 105 tokens; six seconds = 158; one minute = 1,575. A 100% account discount is honored. This is a fixed user quote: provider `usage.duration_ms` is retained for auditing, because the provider bills its generated audio duration rather than the source video's duration. Differences are Vela's cost risk and never create an extra user debit.

The script prefill is deterministic and preserves the original prompt. It does not claim to use DreamStory's separate LLM prompt-optimization service. No second LLM, proprietary prompt package or silent paid preprocessing is introduced.

## Configuration and operation

1. Apply migrations, including `020_studio_audio.sql`.
2. For local development, install dependencies with pnpm. The allowlisted install scripts fetch FFmpeg and set executable permission for the matching ffprobe package. A standalone Nuxt `.output` artifact does **not** include these native packages: install FFmpeg and ffprobe in the runtime image and expose them through `PATH`, or configure absolute `VELA_FFMPEG_PATH` and `VELA_FFPROBE_PATH` values. Resolution is lazy and checks explicit paths first, available local packages second, then PATH. Missing native tools disable audio readiness cleanly; they do not prevent unrelated API routes or the server from loading. Before enabling audio in deployment, verify both executables run under the application user.
3. Configure private S3 storage and the existing ModelArk key/model access. Local storage continues to support voice upload/playback, but cannot expose a localhost video to ModelArk. No public bucket or user-supplied source URL is accepted.
4. Enable `VELA_GENERATION_ENABLED=true` and `VELA_AUDIO_ENABLED=true` explicitly. Audio is disabled by default. No credentials or flags are enabled by this change.
5. Run the existing `pnpm generation:worker` process. It also claims audio jobs.

The API routes use the existing verified-user, legal-acceptance, same-origin and blocked-account guards:

- `GET /api/takes/:takeId/audio`: script, quote and private version metadata.
- `POST /api/takes/:takeId/audio`: `{ requestId, script, expectedPriceTokens, pricingVersion }`.
- `PUT /api/takes/:takeId/audio`: `{ audioFixId: string | null }`; null selects original.
- `GET /api/characters/:id/voice`: current voice or null.
- `PUT /api/characters/:id/voice`: multipart `file` and UUID `requestId`.
- `DELETE /api/characters/:id/voice`: removes the assignment.

Owner locks serialize reservations and receipts. Identical request IDs replay; different payloads with the same ID fail. One active or ambiguous fix per take is admitted, with at most three worker submissions across processes. Wallet reservation, final spend/release and result publication are transactional. Storage quota includes outstanding audio reservations.

A lost paid POST response, timeout, malformed successful reply or stale submitting lease becomes **unknown**. It is never submitted again automatically. Reserved tokens stay held until an operator verifies the provider outcome; automatic reconciliation is not available because this synchronous API does not supply a durable task ID. Clear provider refusals release tokens. A saved response can retry only its download/remux/storage step, never generation. Deleting the generation or blocking the account prevents late activation; no original file is overwritten.

For ordinary video generation, a definitive `OutputAudioSensitiveContentDetected` refusal is identified separately as `sound`. It is not a report against an image reference. The client may prepare the frozen request without sound, but a new request still needs the user to review its current quote and explicitly generate.

## Verification boundary

Local tests exercise real FFmpeg/ffprobe with synthetic audio/video and isolated PostgreSQL. Provider transports are synthetic: no real generation, speech cloning, provider spending or account change was performed. Live Seed Audio access, private S3 delivery and subjective voice quality still require an explicitly enabled account smoke test. The existing BytePlus portrait-verification gate remains in place for character video.

The December 10 regressions also cover silent input, unchanged video-packet hashes, temporary-copy cleanup on success/refusal/unknown response/signing failure, crash-orphan maintenance, concurrent admission at the version limit, failed attempts, legacy receipt replay, and server rejection of reference reports for generated-sound moderation. Quote changes and unknown responses continue to require an explicit action; neither submits a new paid request automatically.
