# Vela Figma offline demo

Development skeleton, not a connected Vela integration. The synthetic checkerboard never uses the reference pixels. No API requests, authentication, credentials, analytics, provider calls, or persistent client storage are implemented.

## Build and verify

From this directory, using Node.js 24 (tested):

```sh
npm ci --ignore-scripts
npm run check
```

`check` typechecks, bundles `dist/main.js` and `dist/ui.html`, and runs Node tests against the bundled main code with a Figma API mock. This package has its own lockfile and does not use or change the Nuxt application dependencies. Build output and node_modules are ignored by the repository.

`manifest.json` intentionally contains no assigned plugin ID: none was created or borrowed. Before a separately authorized Figma development session, obtain the project's development plugin ID through Figma's supported creation flow and add it to a local manifest copy. Point its `main` and `ui` at this package's built files. No installation or Figma runtime test was performed for this change; host acceptance and UI behavior remain manual checks.

## Demo paths

1. Without a reference: choose **Preview synthetic demo without a reference**, then **Import DEMO as a new image fill**. This does not export document content. It adds a labeled synthetic rectangle at the current view center.
2. With a reference: select one frame or image-filled rectangle, click **Inspect current selection**, tick the local export permission, and click **Export local reference**. Preview the synthetic demo, then import. The demo does not derive its pixels from that reference; this path exercises consent, export, preview, and placement only.

Import creates a top-level rectangle on the current page, 24 canvas units to the right of the reference's absolute bounding box. The demo preserves its own 3:2 aspect ratio, uses at most 512 canvas units of width, leaves the source and selection untouched, and does not alter auto-layout or components. Repeated import of the same preview is rejected. Figma Undo removes the import; Figma's normal document synchronization applies to the inserted fixture.

## Boundaries

- Only Figma Design; only one visible frame or image-filled rectangle, 1–32,768 canvas units on each side.
- Local reference PNG: longest edge at most 1,024 pixels, at most 4 MiB; no upscaling. Export uses absolute bounds to bound effects. Complex nested frames can still be expensive to render; no timeout/cancellation guarantee is claimed.
- Consent is checked by the main bridge, bound to an inspected selection, and invalidated when selection/page changes. Geometry changes/deleted sources reject pending actions. Same-geometry content edits are not tracked: consent covers the current contents when Export is clicked, not an immutable document revision.
- Strict request allowlist, IDs and booleans; imports accept only a main-owned fixture result ID, never arbitrary URLs or bytes from the UI. PNG header/size checks are bounds checks, not a full decoder; `createImage` is the native decode boundary.
- Manifest blocks network access. Exported pixels live in the UI preview only; object URLs are revoked on context reset or replacement and disappear when the UI closes. The main retains selection metadata, not reference bytes. There is no clientStorage or document pluginData write.
- Raster fills remain editable as image fills (move, resize, crop, replace). They do not become vector paths, editable text, or separated subject layers.

For research, proposed central API needs, authentication, and release prerequisites, see [the integration plan](../../docs/integrations/figma-plugin.md).
