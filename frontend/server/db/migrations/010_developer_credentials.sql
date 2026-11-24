CREATE TABLE developer_credentials (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL REFERENCES app_users(id),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  scopes text[] NOT NULL CHECK (cardinality(scopes) BETWEEN 1 AND 5 AND scopes <@ ARRAY['models:read','balance:read','projects:read','assets:read','generations:quote']::text[]),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL CHECK (expires_at > created_at AND expires_at <= created_at + interval '90 days'),
  revoked_at timestamptz,
  last_used_at timestamptz
);
CREATE INDEX developer_credentials_owner_idx ON developer_credentials(owner_id);
-- One fixed-window counter per owner, shared across all credentials and processes.
CREATE TABLE developer_api_usage (
  owner_id text PRIMARY KEY REFERENCES app_users(id),
  window_start timestamptz NOT NULL,
  requests integer NOT NULL CHECK (requests BETWEEN 1 AND 60)
);
