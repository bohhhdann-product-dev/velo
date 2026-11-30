# Product flow repair — 30 November 2026

Local-only delivery. No push, PR, merge, deployment, paid provider execution, real purchase or new legal acceptance was performed in this pass.

## What changed

- Upload failures were caused by expired temporary AWS credentials in the local S3 configuration. The local preview now uses the existing private filesystem storage driver. JPEG, PNG and WebP decoding, metadata removal, owner-scoped access and upload receipts remain enforced. S3 credential/outage failures now return a sanitized, actionable storage error rather than an unrelated sign-in error; retry retains the original upload identity.
- Character placement now stays busy through project creation and navigation. Rapid clicks or switching image/video while pending cannot add a second generator. A failed navigation can reopen the already-created node. Body-stage instructions explicitly request a full-length front photo.
- Resize controls have a 44px target, a rounded contour outside CSS zoom, pointer capture/cancel handling, horizontal or vertical drag and keyboard steps. New generators default to one output; new videos use supported 480p, normalized to 720p for H3. Existing saved draft settings are preserved. The Sound control is removed from the UI.
- The generator output connector opens Image/Video continuation. Without a completed output it explains why continuation is unavailable. With a completed output it pins that result as the next generator's reference, including when a newer take is queued.
- Model search lists the expanded provider catalog and quotes each priced option using the same generation quote calculation. Unknown prices are explicitly pending. Catalog-owned readiness messages are translated into Ukrainian.
- Runtime theme switching exposed stale text colors on interactive controls in native Safari. Removing the global text-color transition makes theme ink update immediately; dark → light → dark → light was rechecked visually. Background, border and opacity transitions remain.
- Product navigation has no admin entry. Collapsed navigation offers useful hover/focus/click menus, only one open at a time. Tokens have a Vela coin mark and revised purchase layout. Token activity starts collapsed. The canvas/chrome corner has one continuous background and radius.

## Native UI evidence

The authenticated local character flow was completed using bundled fictional sample imagery: upload face → approve face → upload body → approve body → build reference sheet → save character → use in image. The saved character and its private sheet persisted. This is a composed reference sheet, not an AI provider generation. This run exposed the duplicate-click placement defect described above; its fix has mounted component coverage.

Native Safari checks also confirmed:

- token activity initially hidden, then opens and closes;
- collapsed Characters and Canvas menus expose appropriate links and replace each other;
- image model menu shows prices for existing Seedream choices and pending prices for Voplica; searching “Nano” filters the list;
- an empty generator connector displays the unavailable-result explanation;
- keyboard resize grows and shrinks a node and autosaves;
- isolated demo image generation reaches a completed result; its connector creates a video generator with one output and 480p; simulated video generation reaches a video result;
- zoom increases/decreases and Fit adjusts to the resulting graph;
- the admin entry is absent from product navigation.

Native coordinate drag was blocked by the computer-use service returning `noWindowsAvailable`, although accessibility actions and screenshots remained available. Pointer resize is covered by mounted event tests at 50% zoom, including shrink, undo and cancellation; do not describe that as a completed physical mouse-drag acceptance test. No full mobile/touch/language matrix was run. New registration or legal acceptance was not repeated; the existing authenticated test account was used.

## Automated verification

- Server suite: 159 passed, 0 failed, 0 skipped, using a disposable loopback PostgreSQL database and synthetic provider transports.
- Studio suite: graph/reference identity, pricing/defaults, prompt/crop behavior, viewport geometry, mounted resize/continuation and character-placement regressions passed.
- Live-store suite: upload retries, saved projects, character actions, polling/account isolation, model limits and billing idempotence passed.
- Mounted locale and sidebar suites, preferences, Nuxt typecheck and production build passed.
- Integration uncovered stale fixtures assuming the former video defaults and shorter catalog. Fixtures now explicitly state their intended supported settings; H3's unsupported 480p request is separately rejected.

## Provider and catalog limits

[Provider research](../research/voplica-catalog-2026-11-30.md) lists 11 Voplica image models and 6 video models. The 11 image adapters and existing H3 recipes have contract/lifecycle tests. Four additional video families are catalog-only until their family-specific recipes are verified. Voplica pricing remains blocked pending a reliable tariff or bounded quote; no generation is advertised as zero-cost or given another provider's price. Live provider dispatch remains disabled.

[Reference-library research](../research/reference-catalog-2026-11-30.md) explains the Magnific/Freepik source and supplier options. A large embedded reference catalog requires suitable commercial rights, provider-transfer permission and an acquired collection. No supplier catalog was copied or falsely represented as already available. Recommended launch path: curated owned/licensed collection, then an approved supplier adapter.
