-- The after-the-wedding closeout email's opt-in store (lib/closeout-reminder.ts). Additive only; no existing table is altered.
-- One row per paid buyer who typed their wedding date and ticked the box on the order page. The address is the one on
-- their order (entitlements.customer_email), never typed in the form. Nothing is stored or sent unless the Worker has
-- CLOSEOUT_EMAIL_ENABLED=true. The code also runs this CREATE ... IF NOT EXISTS itself, so a deploy that precedes this
-- migration still works.
CREATE TABLE IF NOT EXISTS closeout_reminders (
  email_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  wedding_date TEXT NOT NULL,
  consent_text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS schema_version (
  migration TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO schema_version (migration) VALUES ('0017_closeout_reminders');
