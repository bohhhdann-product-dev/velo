# Appearance, Ukrainian UI and image models — 2026-11-25

## Delivered behavior

- Image and video model selection uses a keyboard-accessible list with descriptions, selected state, bounded width and an opaque floating surface. Other parameter menus announce their selected radio option and preserve numeric values.
- Studio exposes Seedream 5 Pro, Seedream 5.5 and Seedream 5 Flash. The server validates each model, quotes its reference/output cost, freezes the accepted provider model and routes it through the existing private-media worker. Per-model reference limits are visible. Existing projects retain their model. See [model configuration and pricing](modelark-image-models.md).
- Sidebar utilities are compact Connection, Help, appearance and language controls. The redundant Demo workspace explanation and placeholder profile are removed. Simulated balances still identify themselves as test tokens.
- Project headers are 52px tall. Renaming can shrink within narrow layouts. Public-page preference controls share the header rather than creating an accidental extra row.
- Light mode uses off-white surfaces, dark ink and sage accents across Studio, characters, media, billing, admin, integrations, public pages and dialogs. Photos and media retain their colors. The same font stack serves both themes and languages.
- English/Ukrainian and light/dark preferences persist independently in validated cookies. Public pages render the requested language/theme on the server; client-only Studio routes apply saved appearance before paint. Preferences are scoped per app/request.
- Product copy, menus, settings, errors, accessibility labels and embedded Clerk authentication/account controls switch language reactively. Prompts, project/reference names, model names, technical identifiers and code are preserved.
- All five Help Center articles are available in Ukrainian, including section titles, instructions, tables and captions. Search matches translated article bodies as well as English text and technical identifiers; all code examples and URLs retain their original bytes.
- Versioned legal documents remain in their original English with a Ukrainian notice; localization does not alter accepted legal text or release hashes. Hosted third-party sign-in pages are outside the embedded Clerk locale setting.

## Verified

- All 150 backend tests passed against a separate disposable PostgreSQL instance, with no skips. This covers new model admission, reference prices, selected-model routing and synthetic output ingestion as well as existing account, legal, billing, media and developer API guards. The test container was removed; the development database was not reset.
- Studio, live persistence, onboarding, admin, developer, help and legal suites passed. New preference and mounted locale tests cover reactive switching, Ukrainian search, unchanged user content, interpolation coverage and concurrent SSR isolation.
- The Clerk regression uses the real helper and official update API with a synthetic instance. It checks delayed readiness, both language directions, 196 Ukrainian auth/menu strings, localization-only updates and teardown without network requests.
- Six Help tests cover every article's actual Vue server rendering in both languages, complete translation coverage, protected code/URLs and Ukrainian body search.
- Typecheck and production build passed. Frozen dependency installation passed in the delivery, live preview and isolated demo workspaces.
- Native Chrome inspection covered the new compact utilities/header, model popup and keyboard selection, model-dependent prices and reference limits, light Studio/expanded prompt/library/characters/integrations, live English→Ukrainian switching and preference persistence after reload.
- A simulated Flash run requested two outputs, deducted the displayed 64 test tokens and displayed a completed image preview. With two 2K outputs and one reference, observed totals were Pro 316, 5.5 152 and Flash 64 tokens. No paid generation was sent.
- Local live and demo routes return 200. Concurrent requests with different locale/theme cookies return their own requested HTML language and theme. Both health endpoints keep generation disabled.

## Remaining verification boundary

Chrome later stopped exposing its window (`cgWindowNotFound`); browser-host inventory was also unavailable. Therefore final native acceptance of the output-count radio menu, embedded Clerk Ukrainian form and narrow mobile layouts remains outstanding. Their source, type and mounted regression checks passed; this report does not claim a final visual pass for them.

No real account, legal acceptance, credential, purchase or paid inference was created during these UI checks. No push, merge or deployment was performed.
