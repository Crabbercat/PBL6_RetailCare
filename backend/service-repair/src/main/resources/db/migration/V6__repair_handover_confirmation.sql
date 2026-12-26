ALTER TABLE repair_records
    ADD COLUMN IF NOT EXISTS handed_over_at TIMESTAMPTZ;
