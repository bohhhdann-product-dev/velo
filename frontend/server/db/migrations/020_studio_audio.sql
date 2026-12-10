ALTER TABLE assets DROP CONSTRAINT assets_kind_check;
ALTER TABLE assets ADD CONSTRAINT assets_kind_check CHECK (kind IN ('upload','sheet','generated_image','generated_video','character_voice'));
CREATE TABLE character_voices (
  character_id text PRIMARY KEY REFERENCES characters(id),
  owner_id text NOT NULL REFERENCES app_users(id),
  asset_id uuid NOT NULL REFERENCES assets(id),
  duration_ms integer NOT NULL CHECK (duration_ms BETWEEN 2000 AND 10000)
);
CREATE TABLE take_audio_sources (
  take_id uuid PRIMARY KEY REFERENCES generation_takes(id),
  original_asset_id uuid NOT NULL REFERENCES assets(id),
  duration_ms integer NOT NULL,
  active_fix_id uuid,
  revision integer NOT NULL DEFAULT 0
);
CREATE TABLE take_audio_fixes (
  id uuid PRIMARY KEY,
  take_id uuid NOT NULL REFERENCES generation_takes(id),
  owner_id text NOT NULL REFERENCES app_users(id),
  request_id uuid NOT NULL,
  fingerprint text NOT NULL,
  script text NOT NULL,
  provider_model text NOT NULL,
  source_asset_id uuid NOT NULL REFERENCES assets(id),
  voice_references jsonb NOT NULL DEFAULT '[]',
  duration_ms integer NOT NULL CHECK (duration_ms BETWEEN 4000 AND 360000),
  status text NOT NULL CHECK (status IN ('queued','preparing','submitting','ingesting','done','failed','unknown')),
  output_asset_id uuid REFERENCES assets(id),
  provider_response jsonb,
  price_tokens integer NOT NULL CHECK (price_tokens >= 0),
  token_state text NOT NULL DEFAULT 'reserved' CHECK (token_state IN ('reserved','spent','released')),
  reserved_bytes bigint NOT NULL DEFAULT 0 CHECK (reserved_bytes >= 0),
  source_revision integer NOT NULL,
  lease_token uuid,
  lease_until timestamptz,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(owner_id,request_id)
);
ALTER TABLE take_audio_sources ADD CONSTRAINT take_audio_sources_active_fix FOREIGN KEY(active_fix_id) REFERENCES take_audio_fixes(id);
CREATE UNIQUE INDEX take_audio_one_active ON take_audio_fixes(take_id) WHERE status IN ('queued','preparing','submitting','ingesting','unknown');
CREATE INDEX take_audio_work ON take_audio_fixes(next_attempt_at) WHERE status IN ('queued','preparing','submitting','ingesting');
