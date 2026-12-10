# Private image display

Image delivery separates the files used for viewing from the file sent to a model or downloaded.

| File | Use | Limits |
| --- | --- | --- |
| Source | Download and model reference | Generated provider bytes stay unchanged; uploaded photos use the existing metadata-free WebP normalization, now at most 4096 pixels on either side |
| Preview | Cards, pickers, and initial viewer paint | WebP, at most 1024 pixels on either side |
| View | Full-size image viewer | Optional progressive JPEG, same oriented pixel dimensions, quality 85, at most 16 MiB; created only for opaque images when smaller than the source |

`Take.url` remains the source. `Take.previewUrl` and `Take.viewUrl` are optional so existing results work without a backfill. Viewers show the preview while the full image loads. An unavailable view file falls back to the source; a failed source leaves the preview visible. Download continues to use the source.

New generated image ingestion prepares the optional view under the existing two-job image-processing limit. Alpha-channel images retain their original appearance, and a JPEG larger than the source is discarded. A failed JPEG encode does not discard a valid original. Storage quota and the generation admission reservation include the additional bytes. Transaction rollback, delayed cleanup, and orphan detection include the view key.

When a paid image fits its reserved storage but the extra view does not, ingestion stores the source and preview alone. This also supports jobs accepted before migration 024 with the previous 37 MiB reservation. The decision is made under the existing owner lock and only a storage-quota rejection can omit the view; database and rate-limit errors still propagate. Stored size counts exactly the files written.

All three variants use the same authenticated `/api/assets/:id/file` handler. It checks the current identity, account policy, asset ownership and deletion state before returning bytes or HTTP 304. URLs are stable, but `Cache-Control: private, no-cache` requires revalidation. Files are never made public.

Apply migration `024_image_views.sql` before starting the updated backend. It adds the nullable `assets.view_key`; no existing files are rewritten. Previously uploaded photos and previous generated results retain their files. An old result without a view continues to load its source in the viewer.

Validation: `npm run test:studio`, `npm run typecheck`, and the media, generated-media, generation, crop, video-media and character-output server tests with a separate `VELA_TEST_DATABASE_URL`.
