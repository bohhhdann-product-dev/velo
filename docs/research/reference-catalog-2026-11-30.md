# Vela reference library: source, rights and delivery plan

Verified 30 November 2026. This updates [the original stock investigation](../integrations/magnific-stock-research.md). No stock was copied, no supplier account was created, and no paid calls were made.

## Decision

Build one reference browser around Vela-owned/licensed collections first, then connect a contracted stock supplier. Do not promise a Magnific-sized library merely by adding a search API. The hard dependency is permission to offer the assets inside a competing AI studio and transmit selected images to our generation providers.

Magnific's library is the former Freepik catalog: Freepik is now Magnific, with continuity of its account and stock services. It is an owned/contributor content business, not a hidden free image feed we can reproduce. Magnific advertises 250M+ stock assets across several formats; this marketing count does not establish how many assets a particular API contract exposes. [Official rebrand explanation](https://www.magnific.com/ai/docs/freepik-is-now-magnific), [current plans](https://www.magnific.com/pricing).

## Options

| Source | Suitable use in Vela | Access / cost / blocker |
| --- | --- | --- |
| Magnific / Freepik stock API | Closest visual breadth and reference experience | API Terms §5.1 require a written Ad Hoc License for competitive uses. Vela appears to fall within that definition; obtain written confirmation covering the studio and third-party inference. Ordinary subscription prices are not a resale/embedded-library quotation. |
| Pexels | Potential photos/video discovery adapter if accepted | New API key issuance **and rate-limit increases are paused**. Existing keys default to 200 requests/hour and 20,000/month. Attribution required; bulk catalog replication and AI datasets/training restricted. Do not promise immediate availability. |
| Unsplash | Photo discovery, subject to use-case approval | 50 requests/hour in demo; 1,000/hour after production approval. API integration requires attribution, hotlinked previews and download tracking. A search/display license is not evidence of permission for our provider-upload workflow. |
| Openverse | Discovery of openly licensed assets; useful secondary catalog | Free public API with quotas, limited pagination and no scraping. License metadata exists per asset but Openverse explicitly does not verify ownership/licensing. Validate the original source and retain attribution; filter commercially reusable/modifiable licenses and exclude uncertain entries. |
| Vela-owned / commissioned / specifically licensed assets | Recommended launch collection | No external API dependency; purchase/commission cost must be quoted. Contract should grant SaaS display, user reference use, derivative generation, provider transmission and required retention. Own photos still need applicable model/property permissions. |

Sources: [Magnific API terms](https://www.magnific.com/legal/api-services); [Pexels key status](https://help.pexels.com/hc/en-us/articles/900004904026-How-do-I-get-an-API-key), [limits](https://help.pexels.com/hc/en-us/articles/900005852323-How-do-I-get-unlimited-requests), [use restrictions](https://help.pexels.com/hc/en-us/articles/900005880463-What-are-the-Terms-and-Conditions); [Unsplash documentation](https://unsplash.com/documentation), [API terms](https://unsplash.com/api-terms); [Openverse API](https://api.openverse.org/v1/), [terms](https://docs.openverse.org/terms_of_service).

These are implementation conclusions from the cited supplier terms, not a guarantee that an individual asset is cleared. In particular, training restrictions should not automatically be restated as a ban on every inference reference; obtain an answer for Vela's exact processing flow.

## Product MVP

A useful initial target is 300–500 deliberately curated references, not an invented inventory of millions: lighting, locations, framing, wardrobe/details, motion briefs and scene composition. That number is a planning target, not assets currently acquired. Use user-uploaded photos for personal character identity; stock portraits must not silently become identity/consent evidence.

Open the reference picker from an empty reference slot or the library. Search, filter by collection/aspect, preview a card and choose “Use reference”. Add the selected item once to the canvas, keeping its name and source attribution. Search pagination is lazy; original bytes are fetched only when used. Distinguish a prompt/style recipe from a licensed image reference so users know what actually conditions the generation.

A library of pose/location ideas can also consist of original written recipes and Vela-owned example images. It should never claim to contain a supplier's licensed inventory until that adapter and agreement are active.

## Backend contract

- `ReferenceSource.search(query, cursor, filters)` returns sanitized IDs, previews, dimensions and rights status; no provider secret or arbitrary remote URL reaches the client.
- `ReferenceSource.resolve(id, ownerId, intendedUse)` verifies a server-side allowlisted source, current rights and quota. It returns a server-side import plan, not permission to fetch any URL.
- `POST /api/reference-library/import` uses an idempotency key and the provider resource ID. Resolve/download on the server, bound redirects, MIME, bytes and pixels, then use the existing owner-scoped asset ingestion pipeline.
- Retain `source`, `resourceId`, creator, original landing URL, license URL/version, rights-document reference, use scope, acquired timestamp and checksum. Record the selected user/project and import event. Supplier attribution travels with the asset.
- Separate licensed preview caching from original storage; enforce the negotiated retention policy. A cached search result must not imply permission to mirror originals into a shared bucket.
- Provider adapters need cancellation, rate-limit backoff, bounded query caching, stale-result notices and server-side SFW filtering. Supplier failure must leave the user's uploads usable.

Tests before activation: duplicate click imports once; revoked/unapproved rights deny import; user A cannot access user B's source; oversized/redirected/private-network URLs fail; unsupported MIME fails; upstream 429 preserves picker state; stale provider IDs fail clearly; attribution survives project save/reload and output provenance.

## Commercial decision still required

Ask the shortlisted supplier for an embedded generative-studio agreement: territories, users, reference/inference rights for BytePlus and Voplica, commercial outputs, retention, preview caching, downloadable originals, stock portrait permissions, removal process, per-download/API pricing and minimum commitment. No supplier has supplied that quotation or granted those rights in this task. Until then, implement the adapter boundary and curate assets with documented rights; do not scrape Magnific or market a mirrored catalog.
