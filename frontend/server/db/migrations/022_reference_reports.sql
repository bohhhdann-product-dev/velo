CREATE TABLE studio_reference_reports (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL REFERENCES app_users(id),
  asset_id uuid NOT NULL REFERENCES assets(id),
  take_id uuid NOT NULL REFERENCES generation_takes(id),
  provider_code text NOT NULL,
  note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX studio_reference_reports_open ON studio_reference_reports(owner_id, asset_id, provider_code) WHERE status = 'open';
CREATE INDEX studio_reference_reports_queue ON studio_reference_reports(status, updated_at DESC);
