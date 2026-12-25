// Partner sales owed to Boss OS. One row per paid website order that carries a partner code
// (never for any other order), keyed by the Stripe payment id. The paid webhook queues the row
// and tries once; the hourly tick (worker.ts, with the delivery retry) tries again until Boss OS
// answers. Nothing is sent, and nothing is logged, until DW_REFERRAL_TOKEN exists.
// Sent: code, payment id, amount without tax, date. Never a name or an email.
// A self-referral cannot be seen from here; it is checked by hand at payout.
// Behaviour test: tests/unit/partner-trace.test.ts.
import { cleanPartnerCode } from '../checkout/partner-code';

export const BOSS_REFERRALS_URL = 'https://boss.sequoiataylor.com/api/boss/outreach/referrals';
export const STUCK_AFTER_MS = 7 * 86400 * 1000;

// Same table as migrations/0021_partner_reports.sql (a test holds them together). Created on
// first use too, so a sale is never lost to a migration that has not been applied yet.
export const CREATE_SQL = `CREATE TABLE IF NOT EXISTS partner_reports (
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
)`;

type Db = { prepare(sql: string): { bind(...values: unknown[]): { run(): Promise<unknown>; all(): Promise<{ results?: unknown[] }> } } };
type PaymentIntent = string | { id: string } | null | undefined;
type PaidSession = { id: string; created?: number; payment_intent?: PaymentIntent; amount_total?: number | null; total_details?: { amount_tax?: number | null } | null; metadata?: Record<string, string> | null };
type Charge = { created?: number; payment_intent?: PaymentIntent; amount?: number; amount_refunded?: number; metadata?: Record<string, string> | null };
export type PartnerEnv = { DB?: unknown; DW_REFERRAL_TOKEN?: string; BOSS_REFERRAL_URL?: string; STRIPE_MODE?: string };
type Row = { payment_ref: string; code: string; amount_cents: number; occurred_at: number; refunded_cents: number; sale_state: string; reported_cents: number | null; reversed_cents: number; first_tried_at: number | null; alerted_at: number | null };

const paymentId = (pi: PaymentIntent) => (typeof pi === 'string' ? pi : pi?.id) || null;
const why = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 200);

/**
 * Queue a paid order's partner sale. Returns its payment id, or null when there is nothing to
 * report. Never throws: a buyer's order is not failed by this. A replay changes nothing.
 */
export async function queuePartnerSale(db: unknown, session: PaidSession, orderId: string): Promise<string | null> {
  const code = cleanPartnerCode(session.metadata?.ref);
  const amount = Number(session.amount_total || 0) - Number(session.total_details?.amount_tax || 0);
  if (!db || !code || amount <= 0) return null;
  const ref = paymentId(session.payment_intent) || session.id;
  try {
    await (db as Db).prepare(CREATE_SQL).bind().run();
    // A row with no order id was made by a refund that arrived first: give it the sale's own figures.
    await (db as Db).prepare(`INSERT INTO partner_reports (payment_ref, order_id, code, amount_cents, occurred_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(payment_ref) DO UPDATE SET order_id=excluded.order_id, amount_cents=excluded.amount_cents, occurred_at=excluded.occurred_at,
        refunded_cents=CAST(ROUND(partner_reports.refunded_cents * 1.0 * excluded.amount_cents / partner_reports.amount_cents) AS INTEGER)
      WHERE partner_reports.order_id IS NULL AND partner_reports.sale_state='pending'`)
      .bind(ref, orderId, code, amount, session.created ? session.created * 1000 : Date.now()).run();
    return ref;
  } catch (error) {
    console.error(JSON.stringify({ event: 'PARTNER_SALE_NOT_QUEUED', stop: 'NAMED STOP [PARTNER_SALE_NOT_QUEUED]', order_ref: ref, code, error: why(error) }));
    return null;
  }
}

/**
 * Note a refund, full or partial, against a partner sale. Stripe copies the checkout's
 * payment_intent_data[metadata] onto the charge, so a charge with no code costs no query.
 * Throws when it cannot write, so the webhook answers 500 and Stripe sends the refund again.
 */
export async function recordPartnerRefund(db: unknown, charge: Charge): Promise<void> {
  const code = cleanPartnerCode(charge.metadata?.ref);
  const ref = paymentId(charge.payment_intent);
  const total = Number(charge.amount || 0);
  const back = Math.min(Number(charge.amount_refunded || 0), total);
  if (!code || !ref || back <= 0) return;
  await (db as Db).prepare(CREATE_SQL).bind().run();
  await (db as Db).prepare(`INSERT INTO partner_reports (payment_ref, code, amount_cents, occurred_at, refunded_cents) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(payment_ref) DO UPDATE SET refunded_cents=MAX(partner_reports.refunded_cents, CAST(ROUND(partner_reports.amount_cents * 1.0 * ? / ?) AS INTEGER))`)
    .bind(ref, code, total, charge.created ? charge.created * 1000 : Date.now(), back, back, total).run();
}

// Due: a sale not yet told, or a refund on a told sale that Boss OS has not acknowledged.
// `reversed_cents` counts against the amount actually reported, which may already be net of a refund.
// A row made by a refund has no order id and waits for the sale: its amount still includes tax.
const DUE_SQL = `SELECT * FROM partner_reports WHERE ((sale_state='pending' AND order_id IS NOT NULL)
  OR (sale_state='sent' AND refunded_cents - (amount_cents - reported_cents) > reversed_cents))`;

/**
 * Tell Boss OS what is due. Returns a named stop when the run itself failed, else null.
 * A report Boss OS does not take stays queued; after seven days of trying it writes one error line.
 */
export async function sendPartnerReports(
  env: PartnerEnv,
  opts: { paymentRef?: string; timeoutMs?: number; fetchImpl?: typeof fetch; now?: number } = {}
): Promise<string | null> {
  const token = env.DW_REFERRAL_TOKEN;
  // A test-mode sale never reaches the real Boss OS: it needs a stand-in named on purpose.
  const base = env.BOSS_REFERRAL_URL || (env.STRIPE_MODE === 'live' ? BOSS_REFERRALS_URL : '');
  if (!token || !base || !env.DB) return null;
  const db = env.DB as Db;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const now = opts.now ?? Date.now();
  try {
    await db.prepare(CREATE_SQL).bind().run();
    const only = opts.paymentRef ? ' AND payment_ref = ?' : '';
    const due = await db.prepare(`${DUE_SQL}${only} ORDER BY attempts, occurred_at LIMIT 20`).bind(...(opts.paymentRef ? [opts.paymentRef] : [])).all();
    for (const row of (due.results ?? []) as Row[]) {
      const isSale = row.sale_state === 'pending';
      const cents = isSale ? row.amount_cents - row.refunded_cents : row.refunded_cents - (row.amount_cents - Number(row.reported_cents));
      if (isSale && cents <= 0) {
        await db.prepare(`UPDATE partner_reports SET sale_state='cancelled' WHERE payment_ref=? AND sale_state='pending'`).bind(row.payment_ref).run();
        continue;
      }
      let failure: string;
      try {
        const res = await fetchImpl(`${base}/${isSale ? 'conversions' : 'reversals'}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
          body: JSON.stringify(isSale
            ? { code: row.code, order_ref: row.payment_ref, amount_cents: cents, occurred_at: row.occurred_at }
            : { code: row.code, order_ref: row.payment_ref, refunded_cents: cents, occurred_at: now }),
          signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000)
        });
        if (res.ok) {
          await (isSale
            ? db.prepare(`UPDATE partner_reports SET sale_state='sent', reported_cents=?, attempts=0, first_tried_at=NULL, alerted_at=NULL, last_error=NULL WHERE payment_ref=? AND sale_state='pending'`)
            : db.prepare(`UPDATE partner_reports SET reversed_cents=?, attempts=0, first_tried_at=NULL, alerted_at=NULL, last_error=NULL WHERE payment_ref=?`)
          ).bind(cents, row.payment_ref).run();
          continue;
        }
        if (isSale && res.status === 400 && (await res.text()).includes('No partner holds the code')) {
          await db.prepare(`UPDATE partner_reports SET sale_state='rejected', last_error='unknown code' WHERE payment_ref=?`).bind(row.payment_ref).run();
          console.log(JSON.stringify({ event: 'PARTNER_CODE_UNKNOWN', order_ref: row.payment_ref, code: row.code }));
          continue;
        }
        failure = `HTTP ${res.status}`;
      } catch (error) {
        failure = why(error);
      }
      const since = row.first_tried_at ?? now;
      const stuck = !row.alerted_at && now - since >= STUCK_AFTER_MS;
      if (stuck) console.error(JSON.stringify({ event: 'PARTNER_REPORT_STUCK', stop: 'NAMED STOP [PARTNER_REPORT_STUCK]', order_ref: row.payment_ref, kind: isSale ? 'sale' : 'reversal', error: failure }));
      await db.prepare(`UPDATE partner_reports SET attempts=attempts+1, first_tried_at=?, alerted_at=?, last_error=? WHERE payment_ref=?`)
        .bind(since, stuck ? now : row.alerted_at, failure, row.payment_ref).run();
    }
    return null;
  } catch (error) {
    console.error(JSON.stringify({ event: 'PARTNER_REPORT_RUN_FAILED', stop: 'NAMED STOP [PARTNER_REPORT_RUN_FAILED]', error: why(error) }));
    return 'NAMED STOP [PARTNER_REPORT_RUN_FAILED]';
  }
}
