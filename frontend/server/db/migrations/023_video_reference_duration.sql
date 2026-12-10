ALTER TABLE assets ADD COLUMN duration_ms integer CHECK (duration_ms > 0);
