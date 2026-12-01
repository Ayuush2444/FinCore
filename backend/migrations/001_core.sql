CREATE TABLE roles (name text PRIMARY KEY);
INSERT INTO roles VALUES ('customer'), ('support'), ('operations'), ('finance'), ('platform');
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL REFERENCES roles(name) DEFAULT 'customer',
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE customer_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id),
  display_name text NOT NULL
);
CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  access_hash text UNIQUE NOT NULL,
  access_expires timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  confirmed_until timestamptz
);
CREATE TABLE refresh_tokens (
  token_hash text PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES sessions(id),
  used_at timestamptz
);
CREATE TABLE mfa_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  consumed_at timestamptz
);
CREATE TABLE wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid REFERENCES users(id),
  label text NOT NULL,
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  frozen boolean NOT NULL DEFAULT false,
  UNIQUE (owner_id, label)
);
CREATE UNIQUE INDEX wallet_system_label ON wallets(label) WHERE owner_id IS NULL;
CREATE TABLE holds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id uuid NOT NULL REFERENCES wallets(id),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  state text NOT NULL CHECK (state IN ('active','captured','released'))
);
CREATE INDEX holds_active ON holds(wallet_id) WHERE state = 'active';
CREATE TABLE beneficiaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id),
  destination_id uuid NOT NULL REFERENCES wallets(id),
  label text NOT NULL,
  UNIQUE(owner_id, destination_id)
);
CREATE TABLE ledger_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE ledger_entries (
  journal_id uuid NOT NULL REFERENCES ledger_transactions(id),
  wallet_id uuid NOT NULL REFERENCES wallets(id),
  side text NOT NULL CHECK (side IN ('debit','credit')),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  PRIMARY KEY (journal_id, wallet_id)
);
CREATE INDEX ledger_wallet ON ledger_entries(wallet_id);
CREATE FUNCTION reject_ledger_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Posted journal data is immutable' USING ERRCODE='23514';
END;
$$;
CREATE TRIGGER ledger_entries_immutable BEFORE UPDATE OR DELETE ON ledger_entries
FOR EACH ROW EXECUTE FUNCTION reject_ledger_mutation();
CREATE TRIGGER ledger_journals_immutable BEFORE UPDATE OR DELETE ON ledger_transactions
FOR EACH ROW EXECUTE FUNCTION reject_ledger_mutation();
CREATE FUNCTION enforce_balanced_journal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE entry_count integer;
DECLARE net numeric;
BEGIN
  SELECT count(*), sum(CASE side WHEN 'credit' THEN amount ELSE -amount END)
    INTO entry_count, net FROM ledger_entries WHERE journal_id = NEW.id;
  IF entry_count <> 2 OR net <> 0 THEN
    RAISE EXCEPTION 'Journal requires two balanced entries' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER balance_on_commit AFTER INSERT ON ledger_transactions
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_balanced_journal();
-- The transaction identifier seals the journal against subsequent inserts.
ALTER TABLE ledger_transactions ADD COLUMN posting_xid xid8 NOT NULL DEFAULT pg_current_xact_id();
CREATE FUNCTION enforce_open_journal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM ledger_transactions WHERE id=NEW.journal_id
      AND posting_xid=pg_current_xact_id()) THEN
    RAISE EXCEPTION 'Journal is closed' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ledger_seal BEFORE INSERT ON ledger_entries
FOR EACH ROW EXECUTE FUNCTION enforce_open_journal();
CREATE TABLE transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id),
  source_id uuid NOT NULL REFERENCES wallets(id),
  destination_id uuid NOT NULL REFERENCES wallets(id),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  journal_id uuid UNIQUE NOT NULL REFERENCES ledger_transactions(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(source_id <> destination_id)
);
CREATE INDEX transfers_owner_time ON transfers(owner_id,created_at DESC,id);
CREATE TABLE idempotency_keys (
  actor_id uuid NOT NULL REFERENCES users(id),
  operation text NOT NULL,
  key text NOT NULL,
  fingerprint text NOT NULL,
  response jsonb,
  PRIMARY KEY(actor_id,operation,key)
);
CREATE TABLE audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES users(id),
  action text NOT NULL,
  resource text NOT NULL,
  request_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE reversals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id uuid UNIQUE NOT NULL REFERENCES transfers(id),
  journal_id uuid UNIQUE NOT NULL REFERENCES ledger_transactions(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE payment_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id uuid NOT NULL REFERENCES wallets(id),
  hold_id uuid UNIQUE NOT NULL REFERENCES holds(id),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','succeeded','failed','refunded')),
  journal_id uuid UNIQUE REFERENCES ledger_transactions(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE provider_events (
  id uuid PRIMARY KEY,
  intent_id uuid NOT NULL REFERENCES payment_intents(id),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  outcome text NOT NULL CHECK (outcome IN ('succeeded','failed')),
  payload_hash text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  intent_id uuid UNIQUE NOT NULL REFERENCES payment_intents(id),
  provider_event_id uuid UNIQUE NOT NULL REFERENCES provider_events(id),
  state text NOT NULL CHECK (state IN ('settled','failed'))
);
CREATE TABLE reconciliation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE reconciliation_items (
  run_id uuid NOT NULL REFERENCES reconciliation_runs(id),
  event_id uuid NOT NULL REFERENCES provider_events(id),
  variance numeric(18,2) NOT NULL,
  matched boolean NOT NULL,
  PRIMARY KEY(run_id,event_id)
);
CREATE TABLE refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  intent_id uuid UNIQUE NOT NULL REFERENCES payment_intents(id),
  journal_id uuid UNIQUE NOT NULL REFERENCES ledger_transactions(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id uuid NOT NULL REFERENCES transfers(id),
  owner_id uuid NOT NULL REFERENCES users(id),
  reason text NOT NULL,
  state text NOT NULL DEFAULT 'open' CHECK(state IN ('open','investigating','resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(transfer_id,owner_id)
);
CREATE TABLE dispute_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  dispute_id uuid NOT NULL REFERENCES disputes(id),
  actor_id uuid NOT NULL REFERENCES users(id),
  state text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE risk_alerts (
  transfer_id uuid PRIMARY KEY REFERENCES transfers(id),
  score integer NOT NULL CHECK(score BETWEEN 0 AND 100),
  flags text[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES users(id),
  channel text NOT NULL CHECK(channel IN ('email','sms')),
  message text NOT NULL,
  delivered_at timestamptz
);
CREATE TABLE background_job_failures (
  job_id text PRIMARY KEY,
  reason text NOT NULL,
  failed_at timestamptz NOT NULL DEFAULT now()
);

