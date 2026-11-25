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

## Visual acceptance still pending

The isolated browser reports `The browser access host is unavailable`. Native Chrome control was repeatedly interrupted by active-window changes. A quiet Chrome testing window was requested; it has not yet been provided. Do not label the whole product or mobile layouts visually verified.

Remaining visual checks on the final source:

1. Full admin filter text and selection menu; short-height sidebar/footer after duplicate-action removal.
2. Both themes and languages at 320, 390, 768 and desktop CSS widths: account cards/details, dialogs, connections and Help captions.
3. Billing/checkout bottom content and recovery on a short viewport; no purchase submission required.
4. Character steps/photo/sheet actions; media and crop dialog footers; generator recovery and format labels.
5. Group and minimap geometry after a locale change and a card-height change, including zoomed canvases.
6. Landing walkthrough step 2 and Clerk footer at narrow widths; no account creation or legal acceptance required.

Local previews: live `http://127.0.0.1:3457/studio`; isolated no-secrets demo `http://127.0.0.1:3458/studio`. Changes remain local.
