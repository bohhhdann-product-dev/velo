-- One account-level workflow. Mock decisions are deliberately distinguishable
-- from any future real provider integration and never grant portrait bindings.
CREATE TABLE identity_verifications (
  owner_id text PRIMARY KEY REFERENCES app_users(id),
  provider text NOT NULL CHECK (provider = 'mock'),
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  session_id uuid NOT NULL UNIQUE,
  provider_applicant_id text NOT NULL UNIQUE,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'approved') = (approved_at IS NOT NULL))
);

CREATE TABLE identity_verification_events (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL REFERENCES app_users(id),
  session_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider = 'mock'),
  event text NOT NULL CHECK (event IN ('started', 'approved', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, event)
);
CREATE INDEX identity_events_owner_created ON identity_verification_events(owner_id, created_at DESC);

-- Source association survives character edits/deletion. A declaration does not
-- prove that a photo is synthetic; known real-person material cannot be relabelled.
ALTER TABLE assets ADD COLUMN character_provenance text
  CHECK (character_provenance IN ('declared_ai', 'real_person'));
UPDATE assets a SET character_provenance = 'real_person'
WHERE EXISTS (
  SELECT 1 FROM characters c WHERE c.owner_id = a.owner_id AND (
    c.document->>'sheetAssetId' = a.id::text
    OR EXISTS (SELECT 1 FROM jsonb_each(COALESCE(c.document->'face'->'photos', '{}'::jsonb)) p WHERE p.value->>'assetId' = a.id::text)
    OR EXISTS (SELECT 1 FROM jsonb_each(COALESCE(c.document->'body'->'photos', '{}'::jsonb)) p WHERE p.value->>'assetId' = a.id::text)
  )
) OR EXISTS (
  SELECT 1 FROM character_versions v WHERE v.owner_id = a.owner_id AND (
    v.sheet_asset_id = a.id
    OR EXISTS (SELECT 1 FROM jsonb_each(COALESCE(v.document->'face'->'photos', '{}'::jsonb)) p WHERE p.value->>'assetId' = a.id::text)
    OR EXISTS (SELECT 1 FROM jsonb_each(COALESCE(v.document->'body'->'photos', '{}'::jsonb)) p WHERE p.value->>'assetId' = a.id::text)
  )
);

-- Close the historical lineage once at migration time; request-time access does
-- not traverse an unbounded generation graph. UNION (not UNION ALL) terminates
-- even if legacy documents contain a cycle. Keep every stored audio variant.
WITH RECURSIVE lineage(source_id, target_id) AS (
  SELECT ref->>'assetId', output.id::text
  FROM generations g CROSS JOIN LATERAL jsonb_array_elements(COALESCE(g.manifest->'references', '[]'::jsonb)) ref
  JOIN generation_takes t ON t.generation_id = g.id
  LEFT JOIN take_audio_sources audio ON audio.take_id = t.id
  CROSS JOIN LATERAL (VALUES (t.output_asset_id), (audio.original_asset_id)) output(id)
  WHERE ref->>'assetId' IS NOT NULL AND output.id IS NOT NULL
  UNION
  SELECT v.sheet_asset_id::text, output.id::text
  FROM generations g CROSS JOIN LATERAL jsonb_array_elements(COALESCE(g.manifest->'references', '[]'::jsonb)) ref
  JOIN character_versions v ON v.id::text = ref->>'characterVersionId' AND v.owner_id = g.owner_id
  JOIN generation_takes t ON t.generation_id = g.id
  LEFT JOIN take_audio_sources audio ON audio.take_id = t.id
  CROSS JOIN LATERAL (VALUES (t.output_asset_id), (audio.original_asset_id)) output(id)
  WHERE output.id IS NOT NULL
  UNION
  SELECT source_asset_id::text, output_asset_id::text FROM take_audio_fixes WHERE output_asset_id IS NOT NULL
), real_assets(id) AS (
  SELECT id::text FROM assets WHERE character_provenance = 'real_person'
  UNION
  SELECT lineage.target_id FROM lineage JOIN real_assets ON lineage.source_id = real_assets.id
)
UPDATE assets SET character_provenance = 'real_person' WHERE id::text IN (SELECT id FROM real_assets);
