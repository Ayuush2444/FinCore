CREATE TABLE correction_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id),
  transfer_id uuid REFERENCES transfers(id),
  intent_id uuid REFERENCES payment_intents(id),
  reason text NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(transfer_id,intent_id)=1),
  UNIQUE (transfer_id),
  UNIQUE (intent_id)
);
CREATE INDEX correction_requests_owner ON correction_requests(owner_id,created_at DESC);

