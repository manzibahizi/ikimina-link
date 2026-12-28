-- IkiminaLink off-chain database (PostgreSQL). Personal data lives ONLY here.
-- The blockchain stores a hash of each profile + every financial transaction.
CREATE TABLE IF NOT EXISTS members (
  address        TEXT PRIMARY KEY,
  full_name      TEXT NOT NULL,
  phone          TEXT NOT NULL,
  national_id    TEXT NOT NULL,
  role           TEXT NOT NULL DEFAULT 'Pending',
  chain_hash     TEXT,                       -- profile hash as recorded on-chain
  wallet_index   BIGINT,                    -- which group wallet the member's actions are signed with
  active         BIGINT NOT NULL DEFAULT 1,
  created_at     TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE TABLE IF NOT EXISTS contributions (
  id          BIGINT PRIMARY KEY,           -- same id as on-chain index
  member      TEXT NOT NULL REFERENCES members(address),
  amount      BIGINT NOT NULL,
  cycle       BIGINT NOT NULL,
  confirmed   BIGINT NOT NULL DEFAULT 0,
  tx_hash     TEXT NOT NULL,
  block       BIGINT NOT NULL,
  ts          BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS loans (
  id          BIGINT PRIMARY KEY,
  borrower    TEXT NOT NULL REFERENCES members(address),
  principal   BIGINT NOT NULL,
  total_due   BIGINT NOT NULL,
  repaid      BIGINT NOT NULL DEFAULT 0,
  months      BIGINT NOT NULL,
  due_at      BIGINT,                       -- unix time the loan must be repaid by
  late_fees   BIGINT NOT NULL DEFAULT 0,
  status      TEXT NOT NULL,
  approver    TEXT,
  reason      TEXT,
  tx_hash     TEXT NOT NULL,
  block       BIGINT NOT NULL,
  ts          BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS repayments (
  id          BIGSERIAL PRIMARY KEY,
  loan_id     BIGINT NOT NULL REFERENCES loans(id),
  amount      BIGINT NOT NULL,
  remaining   BIGINT NOT NULL,
  tx_hash     TEXT NOT NULL,
  block       BIGINT NOT NULL,
  ts          BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS meetings (
  id            BIGINT PRIMARY KEY,
  title         TEXT NOT NULL,
  minutes_text  TEXT,                        -- full minutes stay off-chain
  minutes_hash  TEXT NOT NULL,               -- anchored on-chain
  tx_hash       TEXT,
  ts            BIGINT
);

CREATE TABLE IF NOT EXISTS audit_flags (
  id        BIGSERIAL PRIMARY KEY,
  auditor   TEXT NOT NULL,
  kind      TEXT NOT NULL,
  ref_id    BIGINT NOT NULL,
  ok        BIGINT NOT NULL,
  note      TEXT,
  tx_hash   TEXT NOT NULL,
  ts        BIGINT NOT NULL
);

-- Every chain event we have indexed (idempotent: unique tx+log index)
CREATE TABLE IF NOT EXISTS chain_events (
  tx_hash    TEXT NOT NULL,
  log_index  BIGINT NOT NULL,
  block      BIGINT NOT NULL,
  name       TEXT NOT NULL,
  args_json  TEXT NOT NULL,
  ts         BIGINT NOT NULL,
  PRIMARY KEY (tx_hash, log_index)
);

CREATE TABLE IF NOT EXISTS sync_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS penalties (
  id        BIGINT PRIMARY KEY,
  member    TEXT NOT NULL REFERENCES members(address),
  amount    BIGINT NOT NULL,
  reason    TEXT NOT NULL,
  paid      BIGINT NOT NULL DEFAULT 0,
  tx_hash   TEXT NOT NULL,
  ts        BIGINT NOT NULL
);

-- Rotating savings (gusaranganya): who receives the pot in which cycle
CREATE TABLE IF NOT EXISTS payout_order (position BIGINT PRIMARY KEY, address TEXT NOT NULL REFERENCES members(address));
CREATE TABLE IF NOT EXISTS payouts (
  cycle        BIGINT PRIMARY KEY,
  beneficiary  TEXT NOT NULL REFERENCES members(address),
  amount       BIGINT NOT NULL,
  approved     BIGINT NOT NULL DEFAULT 0,
  paid         BIGINT NOT NULL DEFAULT 0,
  tx_hash      TEXT,
  ts           BIGINT
);

-- Login accounts (PIN is stored as a salted scrypt hash, never in clear)
CREATE TABLE IF NOT EXISTS users (
  address       TEXT PRIMARY KEY REFERENCES members(address),
  pin_hash      TEXT NOT NULL,
  salt          TEXT NOT NULL,
  must_change   BIGINT NOT NULL DEFAULT 1,
  failed        BIGINT NOT NULL DEFAULT 0,
  locked_until  BIGINT NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
  token    TEXT PRIMARY KEY,
  address  TEXT NOT NULL REFERENCES members(address),
  expires  BIGINT NOT NULL
);

-- Simulated Mobile Money payments (the on-chain record is made when the member approves)
CREATE TABLE IF NOT EXISTS momo_payments (
  id            BIGSERIAL PRIMARY KEY,
  ref           TEXT NOT NULL UNIQUE,
  member        TEXT NOT NULL REFERENCES members(address),
  phone         TEXT NOT NULL,
  purpose       TEXT NOT NULL,               -- contribution | repayment | penalty
  amount        BIGINT NOT NULL,
  cycle         BIGINT,
  loan_id       BIGINT,
  penalty_id    BIGINT,
  status        TEXT NOT NULL DEFAULT 'pending',  -- pending | success | failed | declined | expired
  reason        TEXT,
  receipt_no    TEXT,
  tx_hash       TEXT,
  created_at    BIGINT NOT NULL,
  completed_at  BIGINT
);

CREATE INDEX IF NOT EXISTS idx_contrib_member ON contributions(member);
CREATE INDEX IF NOT EXISTS idx_loans_borrower ON loans(borrower);
CREATE UNIQUE INDEX IF NOT EXISTS idx_members_phone ON members(phone) WHERE phone != '';
