-- IkiminaLink off-chain database (SQLite). Personal data lives ONLY here.
-- The blockchain stores a hash of each profile + every financial transaction.
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS members (
  address        TEXT PRIMARY KEY,
  full_name      TEXT NOT NULL,
  phone          TEXT NOT NULL,
  national_id    TEXT NOT NULL,
  role           TEXT NOT NULL DEFAULT 'Pending',
  chain_hash     TEXT,                       -- profile hash as recorded on-chain
  active         INTEGER NOT NULL DEFAULT 1,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS contributions (
  id          INTEGER PRIMARY KEY,           -- same id as on-chain index
  member      TEXT NOT NULL REFERENCES members(address),
  amount      INTEGER NOT NULL,
  cycle       INTEGER NOT NULL,
  confirmed   INTEGER NOT NULL DEFAULT 0,
  tx_hash     TEXT NOT NULL,
  block       INTEGER NOT NULL,
  ts          INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS loans (
  id          INTEGER PRIMARY KEY,
  borrower    TEXT NOT NULL REFERENCES members(address),
  principal   INTEGER NOT NULL,
  total_due   INTEGER NOT NULL,
  repaid      INTEGER NOT NULL DEFAULT 0,
  months      INTEGER NOT NULL,
  status      TEXT NOT NULL,
  approver    TEXT,
  reason      TEXT,
  tx_hash     TEXT NOT NULL,
  block       INTEGER NOT NULL,
  ts          INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS repayments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_id     INTEGER NOT NULL REFERENCES loans(id),
  amount      INTEGER NOT NULL,
  remaining   INTEGER NOT NULL,
  tx_hash     TEXT NOT NULL,
  block       INTEGER NOT NULL,
  ts          INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS meetings (
  id            INTEGER PRIMARY KEY,
  title         TEXT NOT NULL,
  minutes_text  TEXT,                        -- full minutes stay off-chain
  minutes_hash  TEXT NOT NULL,               -- anchored on-chain
  tx_hash       TEXT,
  ts            INTEGER
);

CREATE TABLE IF NOT EXISTS audit_flags (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  auditor   TEXT NOT NULL,
  kind      TEXT NOT NULL,
  ref_id    INTEGER NOT NULL,
  ok        INTEGER NOT NULL,
  note      TEXT,
  tx_hash   TEXT NOT NULL,
  ts        INTEGER NOT NULL
);

-- Every chain event we have indexed (idempotent: unique tx+log index)
CREATE TABLE IF NOT EXISTS chain_events (
  tx_hash    TEXT NOT NULL,
  log_index  INTEGER NOT NULL,
  block      INTEGER NOT NULL,
  name       TEXT NOT NULL,
  args_json  TEXT NOT NULL,
  ts         INTEGER NOT NULL,
  PRIMARY KEY (tx_hash, log_index)
);

CREATE TABLE IF NOT EXISTS sync_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE INDEX IF NOT EXISTS idx_contrib_member ON contributions(member);
CREATE INDEX IF NOT EXISTS idx_loans_borrower ON loans(borrower);
