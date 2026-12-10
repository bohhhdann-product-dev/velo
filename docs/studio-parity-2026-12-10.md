# Studio comparison, 26 November–10 December 2026

This pass reviewed the complete inventory of 93 DreamStory PRs updated during the period (88 merged, 5 open), compared Studio changes with Vela at `cd4654e`, and inspected the applicable diffs. The [6 December pass](studio-parity-2026-12-06.md) remains the baseline: soundtracks, character voices, prompt copy/clear, reference reuse, video continuation, scenes and film direction already exist.

Implementations use Vela’s own API, persistence, private storage, design tokens and English/Ukrainian interface. No proprietary photographs, preset catalog or private repository files are imported.

## Applicable changes

| Upstream PRs | Vela result and boundary |
| --- | --- |
| #794 | Audio version selection already existed. Failed attempts must not consume the successful-version allowance or hide older successful versions. Original and completed versions remain selectable. |
| #800, #806 | Improve audio prepares a muted temporary video, preserving the picture stream; it never falls back to the original soundtrack. Scripts without dialogue get explicit no-dialogue instructions. Vela has no upstream-style language-model prefill cache or age parser, so those fixes do not map to its code. |
| #838 | Output-audio refusal has a distinct message. An explicit action prepares the frozen failed request without sound and with one output; the user reviews the new quote and presses Generate separately. Missing original references stop recovery instead of substituting current inputs. A sound refusal does not offer a reference report. |
| #809, #815; follow-up to #769 | Small previews on cards and a preview-first viewer, followed by a lighter full-size image where available. Generated originals remain available for download and provider inputs. New view derivatives are private, quota-accounted and included in rollback/cleanup. |
| #840 | Newly uploaded images are normalized with a 4096 px maximum side before they enter the character-sheet flow. Existing images are not rewritten. The existing 40-megapixel decode and upload byte limits remain. |
| #810 | Finished take cards can be named and used through `@handle`, with durable per-take aliases, original-card connections and server-side conversion to the exact ordered references. Connected chips show bounded names. Unknown mentions receive an advisory warning; they can be literal dialogue/social handles. Connected-media ownership and readiness remain enforced. Generated-still continuation carries people-preserving guidance. |
| #827 | Named reference chips fit narrow generator cards; video results have video-specific wording. |
| #829 | Vela creates the project/generator before dispatch, so the upstream navigation race does not exist. Repeated-run regression verifies the generator is not duplicated. |
| #819 | A draft has a pencil beside its title. Enter/check saves, Escape/cancel cancels, the field survives background updates, and failures retain the edit for retry. Automatic handles follow the name; manually chosen handles remain. |
| #807, #817 | Vela already preserves an immutable published character while face/body/sheet edits are a draft. Actions now say Save changes and Discard changes. Fixed local-mode discard of a reactive published snapshot. Upstream’s five-look AI-builder history/restore UI is not claimed as implemented in Vela. |
| #798 | Vela already exposes separate face/body notes and invalidates the relevant approvals when they change. Its character flow uses uploaded photographs rather than casting-generated faces. |
| #814, #821 | Vela already has one page container, responsive face/body steps and explicit approval labels. Casting grids, trait-card toggles, outfit actions and their cut-off sticky action bar do not exist in its real-photo flow. |
| #802 | Vela’s photo builder has no percentage renderer that can display 8100%. Private media retain stable URLs with authenticated revalidation. Output ingestion already belongs to each job lifecycle, but the standalone worker is sequential: this pass does not claim the upstream separate image-concurrency pool. |

## Deliberate boundaries

- **Real-photo versus AI casting:** #754, #803, #805, #812, #818, #820, #822 and #823 concern a distinct casting/trait/AI-photo-set creation mode. Vela retains its agreed face/body uploads and sheet editing. It does not gain an unfinished second builder or copied trait illustrations.
- **Outfits:** #771, #779, #808, #828 and #830 depend on the separate outfit prototype and its tagged three-angle sheets. They remain outside Vela’s currently shipped character flow.
- **Identity and private media:** #759, #760, #768, #786, #804, #811, #813 and #816 depend on provider portrait registration, creator verification, admin-owned masked copies, public preset buckets or DreamStory deployment configuration. Vela’s private photo access and identity gates are preserved.
- **Producer exemptions and moderation administration:** #796/#797 depend on DreamStory producer/KYC roles and its automatic upload classification/reporting system. Vela has no equivalent role or gate. These are not copied as a blanket bypass of Vela account/provider policies.
- **Editorial catalog:** #752/#761 do not grant a license to import DreamStory/Magnific stock. Vela’s own Library/filtering remains.
- **Other product surfaces:** creator profile/access, fan chat/player, drama publishing/review, episodes/subtitles, wallet subscriptions, notifications and admin-only changes are outside the requested generation Studio pass. Test-only upstream fixes use a different runtime; Vela tests its own behavior.
- **Open PRs:** #763, #791, #799, #837 and #839 were open at the inventory snapshot. In particular, the Drama writer and Canvas assistant are not treated as merged Studio functionality.

## Validation and operation

The integrated version passes all **185 server tests, with zero failures or skips**, against a disposable PostgreSQL instance. Studio/store and mounted Vue regressions, live autosave/retry tests, locale tests, Nuxt typecheck and production build also pass. Audio tests inspect real FFmpeg output, including unchanged picture packets and a silent source. Media tests cover private access, stale image loads, original fallback, quota accounting and the older smaller-reservation rollout case.

Independent cross-review found and fixed three integration edges: a take's still and its full video count as distinct inputs; restoring a refused request rejects new graph cycles before changing anything; reference/voice guidance cannot make the final prompt exceed Vela's existing 12,000-character limit. The last check runs before token reservation and job insertion, with worker/adapter safeguards for old queued manifests. Nine generated stills share one compact continuity instruction. This is Vela's document limit, not an asserted provider tariff or prompt limit.

Native Chrome checks on the isolated production preview covered draft inline rename, generated-result rename, `@` selection/insertion, the original named reference in a new video generator, an explicitly simulated failure/refund/retry/completed video, and opening/closing an image preview. Light-theme layout was visually inspected; dark-theme/Ukrainian switching was verified through the accessibility tree. Native capture occasionally returned a stale image or a capture error, so this is **not** complete visual acceptance of every theme, narrow viewport, published-character flow or real audio-refusal state. Those latter behavior edges have mounted/store/server coverage; no paid provider acceptance test is claimed.

No paid generation, account creation, new legal acceptance, credential change, push, PR or public deployment was performed during this pass.

Apply migration `024_image_views.sql` before starting an updated API/worker against an existing live database. It adds an optional derivative key; old assets continue using their existing preview/original. Provider enablement and production readiness remain unchanged.
