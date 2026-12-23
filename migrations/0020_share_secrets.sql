-- Who may touch a share (additive). A share is made with the owner's secret; the first phone to press Join
-- within seven days gets the partner's. Only SHA-256 hashes are stored. left_at = the partner left.
-- used_day/used = this share's requests today (lib/plan-share.ts).
ALTER TABLE app_plan_shares ADD COLUMN owner_hash TEXT;
ALTER TABLE app_plan_shares ADD COLUMN created_at INTEGER;
ALTER TABLE app_plan_shares ADD COLUMN partner_hash TEXT;
ALTER TABLE app_plan_shares ADD COLUMN joined_at INTEGER;
ALTER TABLE app_plan_shares ADD COLUMN left_at INTEGER;
ALTER TABLE app_plan_shares ADD COLUMN used_day TEXT;
ALTER TABLE app_plan_shares ADD COLUMN used INTEGER NOT NULL DEFAULT 0;
INSERT OR IGNORE INTO schema_version (migration) VALUES ('0020_share_secrets');
