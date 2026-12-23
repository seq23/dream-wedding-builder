-- One live share per purchase: which share each paid purchase holds. The purchase is stored only as a
-- keyed hash (lib/share-proof.ts); raw store and RevenueCat ids are never written. Additive only.
CREATE TABLE IF NOT EXISTS app_share_owners (
  purchase_hash TEXT PRIMARY KEY,
  share_id TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS schema_version (
  migration TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO schema_version (migration) VALUES ('0019_share_purchase');
