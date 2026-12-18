-- Web purchase -> full plan in the app (lib/web-unlock.ts, docs/WEB_TO_APP_UNLOCK.md). Additive only.
-- web_unlock_code: one row per full-plan web purchase whose code was shown; code_hash is an HMAC (WEB_UNLOCK_SECRET)
-- of the code, never the code. web_unlock_device: one row per phone that redeemed it (cap WEB_UNLOCK_MAX_DEVICES);
-- id_hash is an HMAC of RevenueCat's anonymous purchase ID. expires_at 0 = a slot reserved while the grant is made.
CREATE TABLE IF NOT EXISTS web_unlock_code (code_hash TEXT PRIMARY KEY, entitlement_id TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS web_unlock_device (entitlement_id TEXT NOT NULL, id_hash TEXT NOT NULL, granted_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY (entitlement_id, id_hash));
CREATE INDEX IF NOT EXISTS web_unlock_device_id ON web_unlock_device (id_hash);
CREATE TABLE IF NOT EXISTS schema_version (
  migration TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO schema_version (migration) VALUES ('0018_web_unlock');
