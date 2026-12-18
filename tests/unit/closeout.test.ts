// Phase 7: the after-the-wedding closeout email. Built switched off; only a paid buyer who asks gets it, once.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { CLOSEOUT_KIND, closeoutDue, parseWeddingDate, purgeCloseoutRows } from '@/lib/closeout-reminder';
import { handleCloseoutRequest } from '@/lib/closeout-request';
import { createDownloadToken } from '@/lib/fulfillment';
import { revokeRefundedCharge } from '@/lib/refunds';
import { closeoutStep, emailHash, optOut, runNurture, type NurtureDB } from '@/lib/nurture';

function fakeD1(): NurtureDB & { raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  raw.exec(`CREATE TABLE orders (id TEXT, stripe_session_id TEXT, customer_email TEXT, status TEXT, payment_status TEXT, amount_total INTEGER, created_at TEXT, updated_at TEXT)`);
  raw.exec(`CREATE TABLE entitlements (id TEXT, order_id TEXT, customer_email TEXT, status TEXT, revoked_at TEXT)`);
  const stmt = (sql: string, args: unknown[] = []) => ({
    async run() { const r = raw.prepare(sql).run(...(args as never[])); return { meta: { changes: Number(r.changes) } }; },
    async all() { return { results: raw.prepare(sql).all(...(args as never[])) as Record<string, unknown>[] }; },
    async first() { return (raw.prepare(sql).get(...(args as never[])) as Record<string, unknown>) ?? null; }
  });
  return { raw, prepare: (sql: string) => ({ ...stmt(sql), bind: (...v: unknown[]) => stmt(sql, v) }) } as never;
}
const DAY = 86_400_000;
function resend() {
  const sent: Array<{ to: string; subject: string; text: string; headers: Record<string, string> }> = [];
  const fetchImpl = (async (_url: string, init: { body: string }) => {
    const b = JSON.parse(init.body); sent.push({ to: b.to[0], subject: b.subject, text: b.text, headers: b.headers });
    return new Response(JSON.stringify({ id: `m${sent.length}` }), { status: 200 });
  }) as unknown as typeof fetch;
  return { sent, fetchImpl };
}
const SECRET = 'test-delivery-secret';
const NOW = Date.parse('2027-06-12T15:00:00Z'); // the wedding below was on 2027-06-08
const on = (DB: NurtureDB) => ({ DB, RESEND_API_KEY: 'k', DOWNLOAD_SIGNING_SECRET: SECRET, CLOSEOUT_EMAIL_ENABLED: 'true' });

async function buyerAsked(db: ReturnType<typeof fakeD1>, email = 'Buyer@Example.com', orderAt = '2026-10-01 00:00:00') {
  db.raw.prepare(`INSERT INTO orders VALUES ('o1', 'cs_1', ?, 'PAID', 'paid', 900, ?, NULL)`).run(email, orderAt);
  db.raw.prepare(`INSERT INTO entitlements VALUES ('e1', 'o1', ?, 'ACTIVE', NULL)`).run(email);
  const token = createDownloadToken('e1', NOW - 10 * DAY + 3_600_000, SECRET);
  const answer = await handleCloseoutRequest(on(db), { token, wedding_date: '2027-06-08', consent: true }, NOW - 10 * DAY);
  expect(answer.status).toBe(200);
}

describe('closeout dates', () => {
  it('takes only a real date, up to 30 days back and three years ahead', () => {
    expect(parseWeddingDate('2027-06-08', NOW)).toBe('2027-06-08');
    expect(parseWeddingDate('2027-02-30', NOW)).toBeNull();
    expect(parseWeddingDate('06/08/2027', NOW)).toBeNull();
    expect(parseWeddingDate('2027-04-01', NOW)).toBeNull();
    expect(parseWeddingDate('2031-01-01', NOW)).toBeNull();
    expect(parseWeddingDate(42, NOW)).toBeNull();
  });
  it('is due from 3 days after the wedding until 30 days after', () => {
    const w = Date.parse('2027-06-08T00:00:00Z');
    expect(closeoutDue('2027-06-08', w + 2 * DAY)).toBe(false);
    expect(closeoutDue('2027-06-08', w + 3 * DAY)).toBe(true);
    expect(closeoutDue('2027-06-08', w + 29 * DAY)).toBe(true);
    expect(closeoutDue('2027-06-08', w + 30 * DAY)).toBe(false);
  });
});

describe('the order page request', () => {
  it('is off (404) unless CLOSEOUT_EMAIL_ENABLED is exactly true, and stores nothing', async () => {
    const db = fakeD1();
    for (const flag of [undefined, '1', 'TRUE', 'false']) {
      const r = await handleCloseoutRequest({ DB: db, DOWNLOAD_SIGNING_SECRET: SECRET, CLOSEOUT_EMAIL_ENABLED: flag }, { consent: true }, NOW);
      expect(r.status, String(flag)).toBe(404);
    }
    expect(() => db.raw.prepare('SELECT * FROM closeout_reminders').all()).toThrow();
  });
  it('needs the tick, a valid date, a signed link, and an active purchase', async () => {
    const db = fakeD1();
    db.raw.prepare(`INSERT INTO entitlements VALUES ('e1', 'o1', 'a@example.com', 'ACTIVE', NULL), ('e2', 'o2', 'b@example.com', 'REVOKED', NULL)`).run();
    const good = createDownloadToken('e1', NOW + 3_600_000, SECRET);
    const env = on(db);
    expect((await handleCloseoutRequest(env, { token: good, wedding_date: '2027-06-20', consent: false }, NOW)).status).toBe(400);
    expect((await handleCloseoutRequest(env, { token: good, wedding_date: 'soon', consent: true }, NOW)).status).toBe(400);
    expect((await handleCloseoutRequest(env, { token: createDownloadToken('e1', NOW + 3_600_000, 'wrong'), wedding_date: '2027-06-20', consent: true }, NOW)).status).toBe(401);
    expect((await handleCloseoutRequest(env, { token: createDownloadToken('e1', NOW - 1, SECRET), wedding_date: '2027-06-20', consent: true }, NOW)).status).toBe(401);
    expect((await handleCloseoutRequest(env, { token: createDownloadToken('e2', NOW + 3_600_000, SECRET), wedding_date: '2027-06-20', consent: true }, NOW)).status).toBe(403);
  });
  it('stores the address on the order, never one typed in the form', async () => {
    const db = fakeD1();
    db.raw.prepare(`INSERT INTO entitlements VALUES ('e1', 'o1', 'Real@Example.com', 'ACTIVE', NULL)`).run();
    const token = createDownloadToken('e1', NOW + 3_600_000, SECRET);
    const r = await handleCloseoutRequest(on(db), { token, wedding_date: '2027-06-20', consent: true, email: 'stranger@example.com' }, NOW);
    expect(r).toEqual({ status: 200, body: expect.objectContaining({ ok: true }) });
    const rows = db.raw.prepare('SELECT email, email_hash, wedding_date, consent_text FROM closeout_reminders').all() as any[];
    expect(rows).toHaveLength(1);
    expect(rows[0].email).toBe('real@example.com');
    expect(rows[0].email_hash).toBe(await emailHash('real@example.com'));
    expect(rows[0].consent_text).toContain('3 days after my wedding date');
  });
});

describe('the closeout email in the hourly run', () => {
  it('sends nothing while the flag is off, even when a request is stored and due', async () => {
    const db = fakeD1(); const { sent, fetchImpl } = resend();
    await buyerAsked(db);
    const r = await runNurture({ ...on(db), CLOSEOUT_EMAIL_ENABLED: undefined }, NOW, fetchImpl);
    expect(r.closeouts).toBe(0);
    expect(sent).toEqual([]);
  });
  it('sends once to the buyer, 3 days after the wedding, with an unsubscribe and the free name-change guide', async () => {
    const db = fakeD1(); const { sent, fetchImpl } = resend();
    await buyerAsked(db);
    expect((await runNurture(on(db), Date.parse('2027-06-10T12:00:00Z'), fetchImpl)).closeouts).toBe(0); // 2 days after: not yet
    expect((await runNurture(on(db), NOW, fetchImpl)).closeouts).toBe(1);
    expect((await runNurture(on(db), NOW + 5 * DAY, fetchImpl)).closeouts).toBe(0); // never twice
    expect(sent.map((s) => [s.to, s.subject])).toEqual([['buyer@example.com', closeoutStep().subject]]);
    expect(sent[0].text).toContain('https://weddingplannerfree.com/name-change-after-marriage');
    expect(sent[0].text).toContain('Unsubscribe (one click)');
    expect(sent[0].headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    const rows = db.raw.prepare('SELECT kind FROM email_sends').all() as any[];
    expect(rows.map((r) => r.kind)).toEqual([CLOSEOUT_KIND]);
  });
  it('with the Closeout Kit on sale (18 Dec 2026), its button names the kit and its price; the body names none', () => {
    const step = closeoutStep();
    expect(step.cta).toEqual({ label: 'Get the printable Closeout Kit, $9', url: expect.stringMatching(/\/products\/closeout-kit$/) });
    expect(/\$\d/.test([step.subject, step.heading, ...step.paragraphs, ...(step.list ?? [])].join(' '))).toBe(false);
  });
  it('skips an opted-out address and an address with no paid order', async () => {
    const db = fakeD1(); const { sent, fetchImpl } = resend();
    await buyerAsked(db);
    await optOut(db, await emailHash('buyer@example.com'));
    await runNurture(on(db), NOW, fetchImpl);
    const db2 = fakeD1();
    await buyerAsked(db2);
    // A real refund through the webhook code: orders.status stays 'PAID'.
    const stripe = (async () => new Response(JSON.stringify({ data: [{ id: 'cs_1' }] }), { status: 200 })) as unknown as typeof fetch;
    expect(await revokeRefundedCharge(db2 as never, { refunded: true, payment_intent: 'pi_1' }, 'sk_test', stripe)).toEqual(['cs_1']);
    expect((db2.raw.prepare(`SELECT status FROM orders`).get() as any).status).toBe('PAID');
    await runNurture(on(db2), NOW, (resend().fetchImpl));
    expect(sent).toEqual([]);
    expect((db2.raw.prepare(`SELECT COUNT(*) n FROM email_sends WHERE kind = 'closeout'`).get() as any).n).toBe(0);
  });
  it('waits for the 3-day spacing after another email to the same address', async () => {
    const db = fakeD1(); const { sent, fetchImpl } = resend();
    await buyerAsked(db, 'buyer@example.com', '2027-05-01 09:00:00'); // recent order: its review ask is due too
    await runNurture(on(db), NOW, fetchImpl);
    expect(sent.map((s) => s.subject)).toEqual(['A quick question about your wedding planning files']);
    // sent_at is the database clock; put it on the test clock so the spacing is measured from NOW.
    db.raw.prepare(`UPDATE email_sends SET sent_at = ?`).run(new Date(NOW).toISOString().replace('T', ' ').slice(0, 19));
    await runNurture(on(db), NOW + 2 * DAY, fetchImpl);
    expect(sent).toHaveLength(1);
    await runNurture(on(db), NOW + 3 * DAY, fetchImpl);
    expect(sent.map((s) => s.subject)).toEqual(['A quick question about your wedding planning files', closeoutStep().subject]);
  });
  it('the migration matches the table the code creates', () => {
    const sql = fs.readFileSync('migrations/0017_closeout_reminders.sql', 'utf8');
    for (const col of ['email_hash TEXT PRIMARY KEY', 'email TEXT NOT NULL', 'wedding_date TEXT NOT NULL', 'consent_text TEXT NOT NULL']) expect(sql).toContain(col);
  });
});

describe('closeout retention', () => {
  it('skips before the table exists, then deletes requests whose window has passed, sent or not', async () => {
    const db = fakeD1();
    expect(await purgeCloseoutRows(db as never, NOW)).toEqual({ skipped: true });
    await buyerAsked(db); // wedding 2027-06-08
    expect(await purgeCloseoutRows(db as never, NOW)).toEqual({ skipped: false });
    expect(db.raw.prepare('SELECT COUNT(*) n FROM closeout_reminders').get()).toEqual({ n: 1 });
    await purgeCloseoutRows(db as never, Date.parse('2027-07-09T12:00:00Z')); // 31 days after: still inside the cutoff
    expect(db.raw.prepare('SELECT COUNT(*) n FROM closeout_reminders').get()).toEqual({ n: 1 });
    await purgeCloseoutRows(db as never, Date.parse('2027-07-11T12:00:00Z'));
    expect(db.raw.prepare('SELECT COUNT(*) n FROM closeout_reminders').get()).toEqual({ n: 0 });
  });
});
