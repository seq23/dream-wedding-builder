import { createHmac } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as webhook } from '@/app/api/stripe-webhook/route';
import { products } from '@/lib/products';

// A full refund can reach the webhook before the paid event does (Stripe retries a failed paid
// event for days). The buyer must end with no access and no delivery email, in every order of
// arrival. The real route runs against SQLite with the real migrations; Stripe and Resend are
// stand-ins.

const SQL = await initSqlJs();
const runtime = vi.hoisted(() => ({ env: {} as Record<string, unknown> }));
vi.mock('@/lib/cloudflare-runtime', () => ({ runtimeEnv: async () => runtime.env }));

function d1(db: any) {
  const exec = (sql: string, args: any[]) => {
    const stmt = db.prepare(sql); stmt.bind(args.map((a) => (a === undefined ? null : a)));
    const rows: any[] = []; while (stmt.step()) rows.push(stmt.getAsObject()); stmt.free();
    return rows;
  };
  const make = (sql: string, args: any[] = []): any => ({
    bind: (...a: any[]) => make(sql, a),
    all: async () => ({ results: exec(sql, args) }),
    first: async () => exec(sql, args)[0] ?? null,
    run: async () => { exec(sql, args); return { meta: { changes: db.getRowsModified() } }; }
  });
  return { prepare: (sql: string) => make(sql), batch: async (list: any[]) => { for (const s of list) await s.run(); } };
}

const originalEnv = { ...process.env };
const originalFetch = global.fetch;

let raw: any;
let emails: number;
let emailDown: boolean;
let lookup: () => Promise<Response>;
/** Sessions Stripe knows by payment intent. It knows a session as soon as it is paid. */
let sessionOf: Record<string, string>;

const rows = (sql: string) => {
  const stmt = raw.prepare(sql); const out: any[] = [];
  while (stmt.step()) out.push(stmt.getAsObject()); stmt.free();
  return out;
};
const access = (session = 'cs_test_1') => rows(`SELECT o.payment_status AS paid, e.status AS access
  FROM orders o JOIN entitlements e ON e.order_id=o.id WHERE o.stripe_session_id='${session}'`)[0];

function send(id: string, type: string, object: unknown) {
  const body = JSON.stringify({ id, type, data: { object } });
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac('sha256', 'whsec_refund_first_only').update(`${t}.${body}`).digest('hex');
  return webhook(new NextRequest('https://weddingplannerfree.com/api/stripe-webhook', {
    method: 'POST', body, headers: { 'stripe-signature': `t=${t},v1=${v1}` }
  }));
}
const paid = (n = 1) => send(`evt_paid_${n}`, 'checkout.session.completed', {
  id: `cs_test_${n}`, payment_status: 'paid', payment_intent: `pi_${n}`, amount_total: 2900, currency: 'usd',
  metadata: { sku: (products.find((p) => p.id === 'checklist-pdf') ?? products[0]).sku }, customer_details: { email: 'buyer@example.com' }
});
const refund = (n = 1, full = true) => send(`evt_refund_${n}_${full ? 'full' : 'part'}`, 'charge.refunded', {
  payment_intent: `pi_${n}`, refunded: full, amount: 2900, amount_refunded: full ? 2900 : 500
});

beforeEach(() => {
  raw = new SQL.Database();
  for (const name of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${name}`, 'utf8').replace('PRAGMA foreign_keys = ON;', ''));
  process.env = {
    ...originalEnv,
    APP_BASE_URL: 'https://weddingplannerfree.com',
    STRIPE_SECRET_KEY: 'sk_test_refund_first_only',
    STRIPE_WEBHOOK_SECRET: 'whsec_refund_first_only',
    DOWNLOAD_SIGNING_SECRET: 'signing'
  };
  runtime.env = { DB: d1(raw), RESEND_API_KEY: 'k' };
  emails = 0; emailDown = false;
  sessionOf = { pi_1: 'cs_test_1', pi_2: 'cs_test_2' };
  lookup = async () => Response.json({ data: [] });
  global.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.startsWith('https://api.stripe.com/v1/checkout/sessions?')) {
      const id = sessionOf[new URL(url).searchParams.get('payment_intent') || ''];
      await lookup();
      return Response.json({ data: id ? [{ id }] : [] });
    }
    if (emailDown) return new Response('{}', { status: 500 });
    emails += 1;
    return Response.json({ id: 'email_1' });
  }) as typeof fetch;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  process.env = { ...originalEnv };
  global.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe('a full refund that arrives before the paid event', () => {
  it('gives no access and sends no delivery email', async () => {
    expect((await refund()).status).toBe(200);
    expect((await paid()).status).toBe(200);
    expect(access()).toEqual({ paid: 'refunded', access: 'REVOKED' });
    expect(emails).toBe(0);
    expect(rows("SELECT processed_at FROM stripe_events WHERE event_id='evt_paid_1'")[0].processed_at).toBeTruthy();
  });

  it('holds when both are replayed', async () => {
    await refund(); await paid(); await refund(); await paid();
    expect(access()).toEqual({ paid: 'refunded', access: 'REVOKED' });
    expect(emails).toBe(0);
    expect(rows('SELECT COUNT(*) AS n FROM orders')[0].n).toBe(1);
  });

  it('holds when the paid event lands while Stripe is still being asked about the refund', async () => {
    let inside: Promise<Response> | undefined;
    lookup = async () => { inside = paid(); await inside; return Response.json({}); };
    await refund();
    expect((await inside!).status).toBe(200);
    expect(access()).toEqual({ paid: 'refunded', access: 'REVOKED' });
    expect(emails).toBe(0);
  });

  it('holds when the refund could not finish: Stripe is asked again, access stays shut', async () => {
    lookup = async () => { throw new Error('Stripe is down'); };
    expect((await refund()).status).toBe(500);
    await paid();
    expect(access()).toEqual({ paid: 'refunded', access: 'REVOKED' });
    expect(emails).toBe(0);
  });

  it('answers 500 when the refund cannot be noted, so Stripe sends it again', async () => {
    sessionOf = {}; // nothing to revoke, so only the note can fail
    raw.exec('DROP TABLE stripe_events');
    expect((await refund()).status).toBe(500);
  });

  it('leaves another buyer alone', async () => {
    await refund(1);
    await paid(2);
    expect(access('cs_test_2')).toEqual({ paid: 'paid', access: 'ACTIVE' });
    expect(emails).toBe(1);
  });
});

describe('what does not change', () => {
  it('a normal order is opened and emailed once, replay included', async () => {
    await paid(); await paid();
    expect(access()).toEqual({ paid: 'paid', access: 'ACTIVE' });
    expect(emails).toBe(1);
  });

  it('a partial refund before the paid event still delivers', async () => {
    await refund(1, false); await paid(); await refund(1, false); await paid();
    expect(access()).toEqual({ paid: 'paid', access: 'ACTIVE' });
    expect(emails).toBe(1);
  });

  it('a partial refund after delivery keeps access', async () => {
    await paid(); await refund(1, false);
    expect(access()).toEqual({ paid: 'paid', access: 'ACTIVE' });
  });

  it('a full refund after delivery still closes it', async () => {
    await paid(); await refund();
    expect(access()).toEqual({ paid: 'refunded', access: 'REVOKED' });
  });
});

describe('a paid event that failed, then a refund, then the retry', () => {
  it('does not email a download link to the refunded buyer', async () => {
    emailDown = true;
    expect((await paid()).status).toBe(500);
    await refund();
    emailDown = false;
    expect((await paid()).status).toBe(200);
    expect(access()).toEqual({ paid: 'refunded', access: 'REVOKED' });
    expect(emails).toBe(0);
  });
});
