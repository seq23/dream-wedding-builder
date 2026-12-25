-- Partner sales owed to Boss OS: one row per paid website order that carries a partner code,
-- keyed by the Stripe payment id (app/api/stripe-webhook/partner-outbox.ts). Additive: a new
-- table, no existing table altered, safe to apply twice. No name, no email.
CREATE TABLE IF NOT EXISTS partner_reports (
  payment_ref TEXT PRIMARY KEY,
  order_id TEXT,
  code TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  occurred_at INTEGER NOT NULL,
  refunded_cents INTEGER NOT NULL DEFAULT 0,
  sale_state TEXT NOT NULL DEFAULT 'pending',
  reported_cents INTEGER,
  reversed_cents INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  first_tried_at INTEGER,
  alerted_at INTEGER,
  last_error TEXT
);
INSERT OR IGNORE INTO schema_version (migration) VALUES ('0021_partner_reports');
