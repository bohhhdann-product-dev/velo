-- Release bytes are preserved exactly: JSONB would reorder object keys and break
-- independent verification of SHA-256(JSON.stringify(LEGAL_RELEASE)).
CREATE TABLE legal_releases (
  id uuid PRIMARY KEY,
  version text NOT NULL UNIQUE CHECK (length(version) BETWEEN 1 AND 128),
  content_hash text NOT NULL UNIQUE CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  status text NOT NULL CHECK (status IN ('draft', 'published')),
  effective_at timestamptz,
  locale text NOT NULL CHECK (locale = 'en'),
  acceptance_statement text NOT NULL CHECK (length(acceptance_statement) BETWEEN 1 AND 4000),
  snapshot_json text NOT NULL CHECK (octet_length(snapshot_json) BETWEEN 2 AND 1048576),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (content_hash = encode(sha256(convert_to(snapshot_json, 'UTF8')), 'hex')),
  CHECK (json_typeof(snapshot_json::json) = 'object'),
  CHECK (snapshot_json::jsonb ?& ARRAY['version', 'status', 'effectiveAt', 'locale', 'statement', 'documents']),
  CHECK (jsonb_typeof(snapshot_json::jsonb->'documents') = 'object'),
  CHECK ((snapshot_json::jsonb->'documents') ?& ARRAY['terms', 'privacy', 'acceptable-use', 'refunds', 'cookies']),
  CHECK (snapshot_json::jsonb->>'version' = version),
  CHECK (snapshot_json::jsonb->>'status' = status),
  CHECK (snapshot_json::jsonb->>'locale' = locale),
  CHECK (snapshot_json::jsonb->>'statement' = acceptance_statement),
  CHECK ((snapshot_json::jsonb->>'effectiveAt')::timestamptz IS NOT DISTINCT FROM effective_at),
  CHECK (status <> 'published' OR effective_at IS NOT NULL),
  UNIQUE (id, version, content_hash, status)
);

CREATE TABLE legal_acceptances (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES app_users(id),
  release_id uuid NOT NULL,
  version text NOT NULL,
  content_hash text NOT NULL,
  release_status text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('draft_acknowledgement', 'terms_acceptance')),
  accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ip_address inet,
  ip_source text NOT NULL CHECK (ip_source = 'socket'),
  user_agent text NOT NULL CHECK (length(user_agent) <= 512),
  device_type text NOT NULL CHECK (device_type IN ('desktop', 'mobile', 'tablet', 'bot', 'unknown')),
  browser text NOT NULL CHECK (length(browser) BETWEEN 1 AND 80),
  os text NOT NULL CHECK (length(os) BETWEEN 1 AND 80),
  FOREIGN KEY (release_id, version, content_hash, release_status)
    REFERENCES legal_releases(id, version, content_hash, status),
  CHECK ((release_status = 'draft' AND mode = 'draft_acknowledgement')
    OR (release_status = 'published' AND mode = 'terms_acceptance')),
  UNIQUE (user_id, release_id, mode)
);
CREATE INDEX legal_acceptances_user_created ON legal_acceptances(user_id, accepted_at DESC, id DESC);

CREATE FUNCTION reject_legal_evidence_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Legal evidence is immutable'; END;
$$;
CREATE TRIGGER legal_releases_immutable BEFORE UPDATE OR DELETE ON legal_releases
  FOR EACH ROW EXECUTE FUNCTION reject_legal_evidence_mutation();
CREATE TRIGGER legal_releases_no_truncate BEFORE TRUNCATE ON legal_releases
  FOR EACH STATEMENT EXECUTE FUNCTION reject_legal_evidence_mutation();
CREATE TRIGGER legal_acceptances_immutable BEFORE UPDATE OR DELETE ON legal_acceptances
  FOR EACH ROW EXECUTE FUNCTION reject_legal_evidence_mutation();
CREATE TRIGGER legal_acceptances_no_truncate BEFORE TRUNCATE ON legal_acceptances
  FOR EACH STATEMENT EXECUTE FUNCTION reject_legal_evidence_mutation();
