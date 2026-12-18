// AFTER-THE-WEDDING CLOSEOUT EMAIL (Phase 7, 18 Dec 2026). Built switched OFF.
//
// The server never stores a buyer's wedding date (the plan lives in the browser), so this email
// goes only to a buyer who asks for it: on the order page, a paid buyer can type their wedding date
// and tick "email me a closeout checklist 3 days after the wedding". That one row is the consent.
//
// Rules enforced here and in lib/nurture.ts, not in a document:
// - nothing is stored or sent unless CLOSEOUT_EMAIL_ENABLED is exactly 'true' on the Worker
// - only an address with a live entitlement on a paid order (a refund stops it), read from our own tables, never typed in the form
// - one closeout email per address, ever (email_sends kind 'closeout'), with one-click unsubscribe
// - it counts toward the same 3-day spacing and daily ceiling as every other marketing email
// - it goes out from 3 days after the wedding date until 30 days after; later than that it is dropped
// - the hourly cron deletes a row once its window has passed (purgeCloseoutRows), sent or not

export const CLOSEOUT_KIND = 'closeout';
export const CLOSEOUT_AFTER_DAYS = 3;
export const CLOSEOUT_WINDOW_DAYS = 30;
export const CLOSEOUT_CONSENT_TEXT = 'Email me one after-the-wedding closeout checklist 3 days after my wedding date.';
const DAY = 86_400_000;

export const CLOSEOUT_REMINDERS_DDL = `CREATE TABLE IF NOT EXISTS closeout_reminders (
  email_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  wedding_date TEXT NOT NULL,
  consent_text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`;

type DB = { prepare(sql: string): { bind(...v: unknown[]): { run(): Promise<unknown>; first(): Promise<any>; all(): Promise<{ results?: any[] }> }; run(): Promise<unknown> } };

export const closeoutEnabled = (env: { CLOSEOUT_EMAIL_ENABLED?: string }) => env.CLOSEOUT_EMAIL_ENABLED === 'true';

const dayStart = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/**
 * A wedding date the buyer typed, as YYYY-MM-DD, or null. Pure. It must be a real calendar date,
 * no more than CLOSEOUT_WINDOW_DAYS in the past (a later reminder would never send) and no more
 * than three years ahead.
 */
export function parseWeddingDate(value: unknown, now = Date.now()): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const t = dayStart(value);
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== value) return null; // 2027-02-30 is not a date
  if (t < now - CLOSEOUT_WINDOW_DAYS * DAY) return null;
  if (t > now + 3 * 365 * DAY) return null;
  return value;
}

/** True when the closeout email is due for this wedding date at `now`. Pure. Dates are read as UTC days. */
export function closeoutDue(weddingDate: string, now: number): boolean {
  const t = dayStart(weddingDate);
  if (Number.isNaN(t)) return false;
  return now >= t + CLOSEOUT_AFTER_DAYS * DAY && now < t + CLOSEOUT_WINDOW_DAYS * DAY;
}

export async function ensureCloseoutTable(db: DB) {
  await db.prepare(CLOSEOUT_REMINDERS_DDL).run();
}

/** Stores (or replaces) one buyer's request. The email always comes from our orders table. */
export async function saveCloseoutReminder(db: DB, email: string, emailHash: string, weddingDate: string) {
  await ensureCloseoutTable(db);
  await db.prepare(
    `INSERT INTO closeout_reminders (email_hash, email, wedding_date, consent_text) VALUES (?, ?, ?, ?)
     ON CONFLICT(email_hash) DO UPDATE SET wedding_date = excluded.wedding_date, consent_text = excluded.consent_text`
  ).bind(emailHash, email, weddingDate, CLOSEOUT_CONSENT_TEXT).run();
}

/** Hourly cron: a request whose sending window has passed is deleted, sent or not (the privacy page's promise).
 * The table exists only after migration 0017 or the first request; before that there is nothing to purge. */
export async function purgeCloseoutRows(db: DB, now = Date.now()): Promise<{ skipped: boolean }> {
  const table = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'closeout_reminders'").bind().first();
  if (!table) return { skipped: true };
  const cutoff = new Date(now - (CLOSEOUT_WINDOW_DAYS + 1) * DAY).toISOString().slice(0, 10);
  await db.prepare('DELETE FROM closeout_reminders WHERE wedding_date < ?').bind(cutoff).run();
  return { skipped: false };
}
