-- Stack Registry business layer: initial schema (Cloudflare D1 / SQLite).
-- Apply: npx wrangler d1 migrations apply stack-registry-db --local   (or --remote once the DB exists)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS customers (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS submissions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  tool_name     TEXT NOT NULL CHECK (length(tool_name) BETWEEN 1 AND 80),
  repo_url      TEXT NOT NULL CHECK (length(repo_url) <= 200 AND repo_url LIKE 'https://%'),
  category      TEXT NOT NULL,
  description   TEXT NOT NULL CHECK (length(description) BETWEEN 1 AND 240),
  email         TEXT NOT NULL CHECK (length(email) <= 254),
  is_maintainer INTEGER NOT NULL DEFAULT 0 CHECK (is_maintainer IN (0,1)),
  status        TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewing','accepted','rejected','published','spam')),
  customer_id   INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  ip_hash       TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_submissions_status_created ON submissions(status, created_at);

CREATE TABLE IF NOT EXISTS orders (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  provider         TEXT NOT NULL CHECK (provider IN ('whop','gumroad')),
  provider_ref     TEXT NOT NULL,             -- Whop payment id (pay_...) / Gumroad sale_id
  product          TEXT NOT NULL,             -- fastTrack | featured | sponsorship | unknown
  provider_product TEXT,                      -- Whop plan/product id or Gumroad permalink
  amount_cents     INTEGER NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  currency         TEXT NOT NULL DEFAULT 'USD',
  status           TEXT NOT NULL CHECK (status IN ('paid','refunded','disputed','active','canceled','failed')),
  customer_id      INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  tool_ref         TEXT,                      -- "Tool name and repo/docs URL" from checkout, if provided
  fulfillment      TEXT NOT NULL DEFAULT 'pending' CHECK (fulfillment IN ('pending','in_progress','delivered','not_required')),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (provider, provider_ref)
);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);

-- Idempotency for webhook deliveries (Whop webhook-id, Gumroad sale_id).
CREATE TABLE IF NOT EXISTS webhook_events (
  provider    TEXT NOT NULL,
  event_id    TEXT NOT NULL,
  event_type  TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (provider, event_id)
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket       TEXT NOT NULL,   -- e.g. submit:<ip_hash>
  window_start INTEGER NOT NULL, -- unix seconds, floored to the window
  count        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, window_start)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  actor      TEXT NOT NULL,      -- system | github:<login> | webhook:<provider> | public
  action     TEXT NOT NULL,      -- submission.created, order.upserted, admin.login, admin.denied, webhook.rejected, ...
  subject    TEXT,               -- e.g. submission:12, order:whop:pay_x
  detail     TEXT                -- short JSON, never secrets or full payloads
);
CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log(at);
