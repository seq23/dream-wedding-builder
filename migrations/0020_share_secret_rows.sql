-- Who may touch a share. A new table beside app_plan_shares (no live table is altered, so applying this
-- twice does nothing). A share is made with the owner's secret; the first phone to press Join within seven
-- days gets the partner's. Only SHA-256 hashes are stored. left_at = the partner left.
-- used_day/used = this share's requests today (lib/plan-share.ts).
CREATE TABLE IF NOT EXISTS app_share_secrets (
  share_id TEXT PRIMARY KEY,
  owner_hash TEXT,
  created_at INTEGER,
  partner_hash TEXT,
  joined_at INTEGER,
  left_at INTEGER,
  used_day TEXT,
  used INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO schema_version (migration) VALUES ('0020_share_secret_rows');
