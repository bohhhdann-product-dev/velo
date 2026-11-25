# UI layout corrections — 25 November 2026

Follow-up to the light theme and Ukrainian release. The reported admin navigation overlap and clipped account filter exposed missing layout checks for translated content. This pass fixes those constraints across shared components and the affected product screens. It does not claim complete visual acceptance.

## Corrections

| Area | Previous behavior | Change |
| --- | --- | --- |
| Workspace sidebar | The two-line admin label exceeded a fixed-height row and crowded the token card. A duplicate project action could be partially clipped. | Content-driven navigation height, separate footer spacing, reachable overflow, fixed-size icons, and one project creation action in the section heading. |
| Token balance | English number formatting remained in Ukrainian. | Locale-aware number formatting and stable icon/text spacing. |
| Admin directory | A 160px filter cap cut off the selected Ukrainian label. Narrow layouts hid NSFW and token columns. | Natural filter width and stacked narrow controls; mobile account cards retain all account fields. Intermediate-width tables can be scrolled by keyboard. |
| Admin account details | Long names, errors and action rows could exceed their container. | Wrapping identity text, zero-minimum grid tracks, flexible confirmation/actions and pagination. |
| Shared controls | Fixed button heights and shrinking icons constrained multiline translations. Dialog headings competed with the close control. | Minimum heights with vertical padding, text wrapping and fixed icons; wrapping modal titles with a separate close target. |
| Generator | Format and recovery labels could overflow. Card growth was absent from selection/group/minimap dimensions. | Reflowing settings/footer; cached measured node sizes for selection, groups and minimap. Explicit fit/resize retains fresh synchronous measurements. |
| Characters and media | Step labels, long character names, captions and preview actions could force width. Small failed outputs could hide recovery text. | Reflowing rows and constrained content; scrollable failed-result recovery; bounded Favorites video sizing. |
| Billing and checkout | The fixed-height workspace shell could clip lower content with no page scroll. | Each page owns vertical scrolling; packs, totals and activity rows reflow. |
| Landing, Help and connections | Fixed walkthrough stages and narrow headings/actions could clip Ukrainian content. | Content-driven walkthrough height, wrapping navigation/CTA rows, shrinking code captions, narrow Help pagination and integration form/action reflow. |

The existing palette, typography, authentication, API, billing policy and generation capabilities are unchanged.

## Verification performed

- Native Chrome reproduced the original clipped admin filter. On the running updated Studio, the Ukrainian admin navigation row contained both lines and had space before the token card. This observation preceded the final duplicate-project-action removal.
- Mounted regression verifies observed card growth from 500px to 720px, group/minimap updates, camera normalization, cached selection reads, zero-size handling, removed-card callbacks and observer cleanup.
- Final integrated `test:studio`, `test:live`, `test:admin`, `test:locale`, Nuxt typecheck and production build passed.
- Earlier in this pass, onboarding, developer UI, Help, Clerk locale and legal export checks passed for the corresponding layout changes. These are component/content checks, not screenshot evidence.
- Independent source review found no actionable issue in the measured-bounds lifecycle, billing scroll containers or shared sidebar/control reflow.
- Reviewed source was synchronized into the running checkout and the isolated demo after checking for concurrent changes. No backend, database or provider configuration was changed; no paid generation, purchase, credential or acceptance was submitted.

## Native product follow-up

The user provided a quiet Chrome window and clarified that the main product is the priority. Native control still encountered intermittent active-window changes; Safari provided a stable fallback for the isolated demo. Chrome subsequently allowed the narrow-screen checks. No browser security or profile settings were changed.

Additional defects reproduced and fixed:

- The Ukrainian sound button squeezed the video model picker until `Seedance 2.5` became `Seedance …`. Sound now has a separate row; the model selector keeps the available width and can wrap long names. Both `Seedance 2.5` and `Seedance 2.5 Flash` were rechecked with sound on/off.
- Billing, checkout, generator quotes and the demo header still used English numeric formatting. They now follow the selected locale. System activity labels are translated by their ledger kind; administrator reasons and unknown labels remain literal user content. Stored amounts and billing policy are unchanged.
- The Characters tabs `All characters` and `Drafts` were still English. Both now have Ukrainian dictionary entries.

Observed native coverage on the final layout:

| Surface | Evidence |
| --- | --- |
| Studio, desktop Safari | Dark English and light Ukrainian; three image model choices; keyboard selection of Flash; expanded prompt; Clear then Cmd+Z restored the original user prompt. |
| Mock generation | Isolated demo only: two image outputs deducted 64 demo tokens; continuing an image into a video node with a starting image produced two mock video outputs, deducted 4,854 demo tokens, and opened a playable result preview. Closing returned focus to the canvas. This validates the UI flow, not provider output quality. |
| Canvas geometry | Cmd+G grouped the selected frame-reference/video-generator pair. The group enclosed the full tall card. Fit reduced the viewport from 87% to 53%; minimap showed the seven nodes. The minimap was then closed. |
| Updated model row | Full `Seedance 2.5` and `Seedance 2.5 Flash` names visible. Sound toggled off; dark-theme controls, group outline and quote remained legible. Quote and demo balance showed Ukrainian separators. |
| Characters | Empty state, draft creation, name/tag editing and transition to the face-photo stage. Required portrait blocks the next action. Body/sheet upload was not repeated in this pass. |
| Library and Favorites | Seeded image cards, captions, favorite state and preview/download controls inspected in light Ukrainian. |
| Studio, Chrome 320×652 | Collapsed sidebar; expanded prompt fits with visible title, Close and Done; all three model choices and their descriptions fit in the menu. Canvas overview is necessarily small at 25%; this is not a claim of complete touch-device usability. |
| Billing, live Chrome | Narrow page can scroll to the final ledger note. After the fix, balance `10 500`, packs `25 000`, Ukrainian currency formatting and `Тестова купівля · 10 000 токенів` were observed in the real signed-in test account. No purchase was submitted. |
| Original reported screenshots | Full account filter visible at desktop and 320px; sidebar label no longer overlaps tokens; narrow account cards retain every field. The grant dialog was inspected and cancelled without submitting anything. |

Integrated Studio and mounted locale checks, Nuxt typecheck and build passed after combining model-row and amount-formatting changes. Mounted locale tests switch EN→UK→EN through actual billing, pending/paid checkout, generator quote and project-header components; they assert exact preservation of custom notes and numeric wallet data. The final two dictionary additions passed the locale suite again. Logs: `/tmp/vela-native-{test-locale,test-studio,typecheck,build}.log` and `/tmp/vela-native-final-locale.log`.

Chrome device emulation was turned off and DevTools closed. The signed-in local Studio was left open. Safari retains only the isolated demo changes (mock jobs and a draft character). No production/backend configuration, credentials, legal acceptance or paid provider calls changed.

## Remaining visual coverage

The isolated browser host remains unavailable. Native checks above cover specific screens and sizes; they do not establish full product acceptance. Still not repeated on the final source:

1. A complete 390px/768px and short-height matrix across both languages and themes, including checkout and connections/Help.
2. Character face/body upload, completed sheet and versioned character-output picker after the latest reflow.
3. Crop/save/recovery dialog and failed-generation actions at narrow sizes (covered by mounted tests, not this native pass).
4. Narrow landing walkthrough and actual Clerk registration/terms layout. No new account or legal acceptance was submitted.
5. Touch gestures and a genuinely comfortable phone canvas workflow; a readable popup alone does not prove that workflow.

Local previews: live `http://127.0.0.1:3457/studio`; isolated no-secrets demo `http://127.0.0.1:3458/studio`. Changes remain local.
