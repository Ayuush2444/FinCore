ALTER TABLE transfers ADD COLUMN risk_checked_at timestamptz;
CREATE INDEX transfers_pending_risk ON transfers(created_at) WHERE risk_checked_at IS NULL;

