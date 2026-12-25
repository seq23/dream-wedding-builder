import { createHmac } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PARTNER_COOKIE, cleanPartnerCode, withPartnerRef } from '@/app/api/checkout/partner-code';
import { POST as checkout } from '@/app/api/checkout/route';
import { CREATE_SQL, STUCK_AFTER_MS, sendPartnerReports } from '@/app/api/stripe-webhook/partner-outbox';
import { POST as webhook } from '@/app/api/stripe-webhook/route';
import { CANONICAL_HOSTS } from '@/lib/site-config';
import { products } from '@/lib/products';
import { middleware } from '@/middleware';
import worker from '../../worker';

// A sale on the website, traced to the partner whose link sent the buyer: the cookie, the
// checkout, the paid and refunded webhooks, and what is told to Boss OS. The real routes run
// against SQLite with the real migrations; only Stripe, Resend and Boss OS are stand-ins.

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

const migration = (name: string) => readFileSync(`migrations/${name}`, 'utf8').replace('PRAGMA foreign_keys = ON;', '');
const CODE_A = 'WED-ABC234';
const CODE_B = 'WED-XYZ789';
const originalEnv = { ...process.env };
const originalFetch = global.fetch;

let raw: any;
let boss: { url: string; body: any; auth: string }[];
let bossAnswer: () => Response | Promise<Response>;
let errors: string[];

const rows = (sql: string) => {
  const stmt = raw.prepare(sql); const out: any[] = [];
  while (stmt.step()) out.push(stmt.getAsObject()); stmt.free();
  return out;
};
const reports = () => rows('SELECT * FROM partner_reports ORDER BY rowid');
const hasTable = () => rows("SELECT name FROM sqlite_master WHERE name='partner_reports'").length === 1;
const sendEnv = () => ({ DB: d1(raw), DW_REFERRAL_TOKEN: 't0ken', BOSS_REFERRAL_URL: 'https://boss.test/api/referrals', STRIPE_MODE: 'test' });

beforeEach(() => {
  raw = new SQL.Database();
  for (const name of readdirSync('migrations').sort()) if (name !== '0021_partner_reports.sql') raw.exec(migration(name));
  process.env = {
    ...originalEnv,
    APP_BASE_URL: 'https://weddingplannerfree.com',
    STRIPE_MODE: 'test',
    STRIPE_SECRET_KEY: 'sk_test_partner_trace_only',
    STRIPE_WEBHOOK_SECRET: 'whsec_partner_trace_only',
    STRIPE_CHECKLIST_PDF_PRICE_ID: 'price_test_checklist',
    DOWNLOAD_SIGNING_SECRET: 'signing',
    DW_REFERRAL_TOKEN: 't0ken',
    BOSS_REFERRAL_URL: 'https://boss.test/api/referrals'
  };
  runtime.env = { DB: d1(raw), RESEND_API_KEY: 'k' };
  boss = []; errors = [];
  bossAnswer = () => new Response('{}', { status: 200 });
  global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const { hostname, pathname, search } = new URL(url);
    if (hostname === 'boss.test' || hostname === 'boss.sequoiataylor.com') {
      boss.push({ url, body: JSON.parse(String(init?.body)), auth: String((init?.headers as Record<string, string>).authorization) });
      return bossAnswer();
    }
    if (hostname === 'api.stripe.com' && pathname === '/v1/checkout/sessions' && search) return Response.json({ data: [{ id: 'cs_test_1' }] });
    if (url === 'https://api.stripe.com/v1/checkout/sessions') {
      return Response.json({ id: 'cs_test_1', url: 'https://checkout.stripe.test/pay', sent: String(init?.body) });
    }
    return Response.json({ id: 'email_1' });
  }) as typeof fetch;
  vi.spyOn(console, 'error').mockImplementation((line: unknown) => { errors.push(String(line)); });
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  process.env = { ...originalEnv };
  global.fetch = originalFetch;
  vi.restoreAllMocks();
});

let eventNo = 0;
async function stripeEvent(type: string, object: unknown, id = `evt_${++eventNo}`) {
  const raw_ = JSON.stringify({ id, type, data: { object } });
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac('sha256', 'whsec_partner_trace_only').update(`${t}.${raw_}`).digest('hex');
  return webhook(new NextRequest('https://weddingplannerfree.com/api/stripe-webhook', { method: 'POST', headers: { 'stripe-signature': `t=${t},v1=${v1}` }, body: raw_ }));
}

const session = (ref?: string) => ({
  id: 'cs_test_1', created: 1_800_000_000, payment_status: 'paid', payment_intent: 'pi_1', amount_total: 2900, total_details: { amount_tax: 0 }, currency: 'usd',
  customer_details: { email: 'buyer@example.com', name: 'Test Buyer' },
  metadata: { sku: products.find((p) => p.id === 'checklist-pdf')?.sku ?? products[0].sku, ...(ref === undefined ? {} : { ref }) }
});
const refund = (cents: number, ref: string | null = CODE_A) => ({
  id: 'ch_1', created: 1_800_000_000, payment_intent: 'pi_1', amount: 2900, amount_refunded: cents, refunded: cents >= 2900, metadata: ref ? { ref } : {}
});

async function visit(path: string, host = 'weddingplannerfree.com') {
  const res = await middleware(new NextRequest(`https://${host}${path}`, { headers: { host, accept: 'text/html' } }));
  return res.cookies.get(PARTNER_COOKIE);
}

async function checkoutParams(cookie?: string) {
  const sku = session().metadata.sku;
  await checkout(new NextRequest('https://weddingplannerfree.com/api/checkout', {
    method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify({ sku })
  }));
  const call = vi.mocked(global.fetch).mock.calls.slice().reverse().find(([u]) => String(u) === 'https://api.stripe.com/v1/checkout/sessions')!;
  return new URLSearchParams(String(call[1]?.body));
}

describe('the partner link', () => {
  it('keeps a well-formed code for 30 days, and only that', async () => {
    expect(await visit(`/?ref=${CODE_A.toLowerCase()}`)).toMatchObject({ value: CODE_A, maxAge: 30 * 86400, secure: true, sameSite: 'lax' });
    for (const bad of ['WED-ABC01O', 'WED-ABC2345', 'ABC234', '<script>', '']) {
      expect(cleanPartnerCode(bad), bad).toBeNull();
      expect(await visit(`/?ref=${encodeURIComponent(bad)}`), bad).toBeUndefined();
    }
    expect(await visit('/')).toBeUndefined();
  });

  it('two links in turn: the later code replaces the earlier one', async () => {
    expect((await visit(`/?ref=${CODE_A}`))?.value).toBe(CODE_A);
    expect((await visit(`/?ref=${CODE_B}`))?.value).toBe(CODE_B);
  });

  it('follows the visitor to a sibling domain, and to no one else', () => {
    const cookie = `x=1; ${PARTNER_COOKIE}=${CODE_A}`;
    const go = (href: string, jar = cookie) => withPartnerRef(href, 'weddingplannerfree.com', jar, CANONICAL_HOSTS);
    expect(go('https://weddingbudgetspreadsheet.com/products/x?a=1#buy')).toBe(`https://weddingbudgetspreadsheet.com/products/x?a=1&ref=${CODE_A}#buy`);
    expect(go('https://weddingplannerfree.com/shop')).toBeNull();
    expect(go('https://www.amazon.com/dp/1')).toBeNull();
    expect(go('mailto:hi@weddingbudgetspreadsheet.com')).toBeNull();
    expect(go('https://weddingbudgetspreadsheet.com/?ref=' + CODE_B)).toBeNull();
    expect(go('https://weddingbudgetspreadsheet.com/', '')).toBeNull();
    expect(go('https://weddingbudgetspreadsheet.com/', `${PARTNER_COOKIE}=nonsense`)).toBeNull();
    expect(CANONICAL_HOSTS.length).toBeGreaterThan(1);
  });
});

describe('checkout', () => {
  it('sends the code on the session and on the payment', async () => {
    const params = await checkoutParams(`${PARTNER_COOKIE}=${CODE_A}`);
    expect(params.get('metadata[ref]')).toBe(CODE_A);
    expect(params.get('payment_intent_data[metadata][ref]')).toBe(CODE_A);
  });

  it('changes nothing for a buyer with no code, or a forged one', async () => {
    const plain = await checkoutParams();
    const forged = await checkoutParams(`${PARTNER_COOKIE}=WED-' OR 1=1`);
    expect([...forged.keys()].sort()).toEqual([...plain.keys()].sort());
    expect([...plain.keys()].filter((k) => k.includes('ref') || k.startsWith('payment_intent'))).toEqual([]);
  });
});

describe('a paid order', () => {
  it('is reported once: code, payment id, amount and date, and nothing about the buyer', async () => {
    expect((await stripeEvent('checkout.session.completed', session(CODE_A), 'evt_sale')).status).toBe(200);
    expect(boss).toEqual([{
      url: 'https://boss.test/api/referrals/conversions', auth: 'Bearer t0ken',
      body: { code: CODE_A, order_ref: 'pi_1', amount_cents: 2900, occurred_at: 1_800_000_000_000 }
    }]);
    // Replayed by Stripe, and the hourly tick after it.
    await stripeEvent('checkout.session.completed', session(CODE_A), 'evt_sale');
    await stripeEvent('checkout.session.completed', session(CODE_A), 'evt_again');
    await sendPartnerReports(sendEnv());
    expect(boss).toHaveLength(1);
    expect(reports()).toHaveLength(1);
    expect(reports()[0]).toMatchObject({ sale_state: 'sent', reported_cents: 2900 });
  });

  it('takes tax off the amount a commission is worked out on', async () => {
    await stripeEvent('checkout.session.completed', { ...session(CODE_A), amount_total: 3100, total_details: { amount_tax: 200 } });
    expect(boss[0].body.amount_cents).toBe(2900);
  });

  it('with no code, or a made-up shape, touches nothing', async () => {
    for (const ref of [undefined, 'FREE-MONEY', 'WED-<b>']) {
      expect((await stripeEvent('checkout.session.completed', { ...session(ref), id: `cs_${ref}` })).status).toBe(200);
    }
    expect(boss).toEqual([]);
    expect(hasTable()).toBe(false);
    expect((await stripeEvent('charge.refunded', refund(2900, null))).status).toBe(200);
    expect(hasTable()).toBe(false);
  });

  it('a well-formed code no partner holds is marked rejected and not asked again', async () => {
    bossAnswer = () => Response.json({ error: `No partner holds the code ${CODE_A}.` }, { status: 400 });
    await stripeEvent('checkout.session.completed', session(CODE_A));
    await sendPartnerReports(sendEnv());
    expect(boss).toHaveLength(1);
    expect(reports()[0].sale_state).toBe('rejected');
  });

  it('with Boss OS down: the buyer is served, the report waits, the next tick sends it', async () => {
    bossAnswer = () => { throw new Error('connect ETIMEDOUT'); };
    expect((await stripeEvent('checkout.session.completed', session(CODE_A))).status).toBe(200);
    expect(rows("SELECT status FROM delivery_attempts")).not.toEqual([]);
    expect(rows('SELECT processed_at FROM stripe_events')[0].processed_at).toBeTruthy();
    bossAnswer = () => new Response('busy', { status: 503 });
    await sendPartnerReports(sendEnv());
    bossAnswer = () => new Response('a 400 about something else', { status: 400 });
    await sendPartnerReports(sendEnv());
    expect(reports()[0]).toMatchObject({ sale_state: 'pending', attempts: 3 });
    bossAnswer = () => new Response('{}', { status: 201 });
    await sendPartnerReports(sendEnv());
    expect(reports()[0]).toMatchObject({ sale_state: 'sent', attempts: 0 });
    expect(boss).toHaveLength(4);
  });

  it('with the queue unwritable, the buyer is still served and the loss is named', async () => {
    raw.exec('CREATE TABLE partner_reports (other TEXT)');
    expect((await stripeEvent('checkout.session.completed', session(CODE_A))).status).toBe(200);
    expect(errors.join('\n')).toContain('NAMED STOP [PARTNER_SALE_NOT_QUEUED]');
  });

  it('without a token nothing is sent and nothing is logged; it is sent once one exists', async () => {
    delete process.env.DW_REFERRAL_TOKEN;
    await stripeEvent('checkout.session.completed', session(CODE_A));
    const env = { ...sendEnv(), DW_REFERRAL_TOKEN: undefined };
    for (let day = 0; day < 30; day += 1) await sendPartnerReports(env, { now: Date.now() + day * 86400_000 });
    expect(boss).toEqual([]);
    expect(errors).toEqual([]);
    expect(reports()[0]).toMatchObject({ sale_state: 'pending', first_tried_at: null });
    await sendPartnerReports(sendEnv());
    expect(boss).toHaveLength(1);
  });

  const tick = async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const jobs: Promise<any>[] = [];
    await worker.scheduled(null, sendEnv() as never, { waitUntil: (p: Promise<unknown>) => { jobs.push(p); } });
    return (await Promise.all(jobs)).filter((j) => j?.job === 'delivery-retry');
  };

  it('the hourly tick sends a waiting report', async () => {
    delete process.env.DW_REFERRAL_TOKEN;
    await stripeEvent('checkout.session.completed', session(CODE_A));
    expect(boss).toEqual([]);
    await tick();
    expect(boss.map((c) => c.url.split('/').pop())).toEqual(['conversions']);
  });

  it('the hourly tick says so when the partner run cannot read its table', async () => {
    raw.exec('CREATE TABLE partner_reports (other TEXT)');
    expect(await tick()).toEqual([{ job: 'delivery-retry', ok: false, detail: 'NAMED STOP [PARTNER_REPORT_RUN_FAILED]' }]);
  });

  it('in Stripe test mode never reaches the real Boss OS', async () => {
    delete process.env.BOSS_REFERRAL_URL;
    await stripeEvent('checkout.session.completed', session(CODE_A));
    expect(boss).toEqual([]);
    await sendPartnerReports({ ...sendEnv(), BOSS_REFERRAL_URL: undefined, STRIPE_MODE: 'live' });
    expect(boss[0].url).toBe('https://boss.sequoiataylor.com/api/boss/outreach/referrals/conversions');
  });

  it('a report stuck for seven days writes one named error line', async () => {
    bossAnswer = () => new Response('down', { status: 502 });
    await stripeEvent('checkout.session.completed', session(CODE_A));
    const start = reports()[0].first_tried_at as number;
    const stuck = () => errors.filter((e) => e.includes('NAMED STOP [PARTNER_REPORT_STUCK]'));
    await sendPartnerReports(sendEnv(), { now: start + STUCK_AFTER_MS - 1 });
    expect(stuck()).toHaveLength(0);
    await sendPartnerReports(sendEnv(), { now: start + STUCK_AFTER_MS });
    await sendPartnerReports(sendEnv(), { now: start + STUCK_AFTER_MS + 3600_000 });
    expect(stuck()).toHaveLength(1);
  });
});

describe('a refund', () => {
  it('after the report: a reversal is sent once, and again only for more money back', async () => {
    await stripeEvent('checkout.session.completed', session(CODE_A));
    expect((await stripeEvent('charge.refunded', refund(1000))).status).toBe(200);
    await sendPartnerReports(sendEnv());
    await sendPartnerReports(sendEnv());
    expect(boss.slice(1).map((c) => [c.url.split('/').pop(), c.body.order_ref, c.body.refunded_cents])).toEqual([['reversals', 'pi_1', 1000]]);
    await stripeEvent('charge.refunded', refund(2900));
    await stripeEvent('charge.refunded', refund(1000)); // an older event, delivered late
    await sendPartnerReports(sendEnv());
    await sendPartnerReports(sendEnv());
    expect(boss.slice(2).map((c) => c.body.refunded_cents)).toEqual([2900]);
  });

  it('before the report: a full refund means nothing is ever told', async () => {
    delete process.env.DW_REFERRAL_TOKEN;
    await stripeEvent('checkout.session.completed', session(CODE_A));
    await stripeEvent('charge.refunded', refund(2900));
    await sendPartnerReports(sendEnv());
    expect(boss).toEqual([]);
    expect(reports()[0].sale_state).toBe('cancelled');
  });

  it('before the report: a partial refund is taken off the sale, with no reversal after', async () => {
    delete process.env.DW_REFERRAL_TOKEN;
    await stripeEvent('checkout.session.completed', session(CODE_A));
    await stripeEvent('charge.refunded', refund(900));
    await sendPartnerReports(sendEnv());
    await sendPartnerReports(sendEnv());
    expect(boss.map((c) => [c.url.split('/').pop(), c.body.amount_cents])).toEqual([['conversions', 2000]]);
    // A second refund on top: what is reversed is only the money not already netted out of the sale.
    await stripeEvent('charge.refunded', refund(1400));
    await sendPartnerReports(sendEnv());
    expect(boss[1].body.refunded_cents).toBe(500);
  });

  // The charge normally carries the code (payment_intent_data metadata). Without it the refund
  // leaves no partner row, and only the webhook's refunded-order exit keeps the sale from being told.
  it.each([['with', CODE_A], ['without', null]])('that arrives before the paid event, %s the code on the charge: Boss OS is told nothing', async (_, ref) => {
    expect((await stripeEvent('charge.refunded', refund(2900, ref))).status).toBe(200);
    expect((await stripeEvent('checkout.session.completed', session(CODE_A), 'evt_paid')).status).toBe(200);
    expect((await stripeEvent('checkout.session.completed', session(CODE_A), 'evt_paid')).status).toBe(200);
    await stripeEvent('charge.refunded', refund(2900, ref));
    await sendPartnerReports(sendEnv());
    expect(boss).toEqual([]);
    expect(rows('SELECT o.payment_status AS paid, e.status AS access FROM orders o JOIN entitlements e ON e.order_id=o.id'))
      .toEqual([{ paid: 'refunded', access: 'REVOKED' }]);
    expect(vi.mocked(global.fetch).mock.calls.filter(([u]) => new URL(String(u)).hostname === 'api.resend.com')).toEqual([]);
  });

  it('a partial refund before the paid event: nothing is told until the sale itself is in', async () => {
    await stripeEvent('charge.refunded', refund(900));
    await sendPartnerReports(sendEnv());
    expect(boss).toEqual([]);
    await stripeEvent('checkout.session.completed', session(CODE_A));
    await sendPartnerReports(sendEnv());
    expect(boss.map((c) => [c.url.split('/').pop(), c.body.amount_cents])).toEqual([['conversions', 2000]]);
  });

  it('that cannot be noted answers 500, so Stripe sends it again', async () => {
    raw.exec('CREATE TABLE partner_reports (other TEXT)');
    expect((await stripeEvent('charge.refunded', refund(2900))).status).toBe(500);
  });
});

describe('the table', () => {
  it('is the same from the migration as from first use, and the migration can be applied twice', () => {
    const shape = (db: any) => db.exec("SELECT name, type, \"notnull\", dflt_value, pk FROM pragma_table_info('partner_reports')")[0].values;
    const a = new SQL.Database(); const b = new SQL.Database();
    a.exec('CREATE TABLE schema_version (migration TEXT PRIMARY KEY)');
    a.exec(migration('0021_partner_reports.sql')); a.exec(migration('0021_partner_reports.sql'));
    b.exec(CREATE_SQL);
    expect(shape(b)).toEqual(shape(a));
  });
});
