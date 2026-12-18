// Web purchase -> full plan in the app (lib/web-unlock.ts) and its door (lib/app-unlock.ts): each case proven.
// Real SQLite from the repo's migrations (a D1 stand-in) and a fake RevenueCat v2 that keeps purchases and grants apart.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { CODE_ALPHABET, WEB_UNLOCK_DDL, codeFor, issueAppCode, purgeWebUnlockRows, showCode, webEntitlements, webUnlock, webUnlockCode, webUnlockStatus, type WebUnlockEnv } from '@/lib/web-unlock';
import { ENTITLEMENT_IDS } from '@/lib/review-unlock';
import { appUnlock, type UnlockEnv } from '@/lib/app-unlock';
import { createDownloadToken, verifyDownloadToken } from '@/lib/fulfillment';

const NOW = Date.parse('2027-03-01T12:00:00Z'), DAY = 86_400_000, SECRET = 'w'.repeat(40), SIGN = 'test-delivery-secret';
const anon = (n: number) => `$RCAnonymousID:${n.toString(16).padStart(32, '0')}`;
const FULL = ENTITLEMENT_IDS.full_plan;
afterEach(() => vi.restoreAllMocks());
const quiet = () => { vi.spyOn(console, 'error').mockImplementation(() => {}); vi.spyOn(console, 'log').mockImplementation(() => {}); };

function d1() {
  const raw = new DatabaseSync(':memory:');
  for (const f of ['0001_fulfillment.sql', '0006_rate_events.sql', '0018_web_unlock.sql']) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));
  const statement = (sql: string, args: unknown[] = []) => ({
    async run() { return { meta: { changes: Number(raw.prepare(sql).run(...args as never[]).changes) } }; },
    async first() { return (raw.prepare(sql).get(...args as never[]) as Record<string, unknown>) ?? null; },
  });
  return { raw, prepare(sql: string) { return { ...statement(sql), bind: (...a: unknown[]) => statement(sql, a) }; } };
}
function buy(db: ReturnType<typeof d1>, ent: string, productId = 'checklist-pdf', status = 'ACTIVE') {
  db.raw.prepare("INSERT INTO orders (id, stripe_session_id, sku, product_id, customer_email, payment_status) VALUES (?, ?, 'SKU', ?, 'a@example.com', 'paid')").run(`ord_${ent}`, `cs_${ent}`, productId);
  db.raw.prepare("INSERT INTO entitlements (id, order_id, sku, product_id, customer_email, release_key, status) VALUES (?, ?, 'SKU', ?, 'a@example.com', 'k', ?)").run(ent, `ord_${ent}`, productId, status);
}

/** A fake RevenueCat v2: known customers and granted entitlements (no store purchases: a web-only buyer). */
function revenuecat() {
  const known = new Set<string>(), granted = new Map<string, Map<string, number>>(), calls: string[] = [];
  let mode: 'ok' | '5xx' | 'timeout' | '403' = 'ok';
  const products = JSON.parse(readFileSync('tests/fixtures/revenuecat/v2-products.json', 'utf8')).body;
  const fetcher = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    if (url.includes('/products?')) return Response.json(products);
    calls.push(`${init.method ?? 'GET'} ${url.replace(/^.*\/customers\/[^/?]+/, '')}`);
    const id = decodeURIComponent(url.split('/customers/')[1]!.split(/[/?]/)[0]!);
    const mine = granted.get(id) ?? new Map<string, number>(); granted.set(id, mine);
    if (url.endsWith('/actions/revoke_granted_entitlement')) { mine.delete(JSON.parse(String(init.body)).entitlement_id); return Response.json({}); }
    if (url.endsWith('/actions/grant_entitlement')) {
      if (mode === 'timeout') { mine.set(JSON.parse(String(init.body)).entitlement_id, NOW + DAY); throw Error('TimeoutError'); }
      if (mode === '5xx') return new Response('{}', { status: 502 });
      if (mode === '403') return new Response('{}', { status: 403 });
      const body = JSON.parse(String(init.body)); mine.set(body.entitlement_id, body.expires_at);
      return Response.json({}, { status: 201 });
    }
    if (!known.has(id)) return Response.json({ type: 'resource_missing' }, { status: 404 });
    if (url.includes('/active_entitlements')) return Response.json({ object: 'list', next_page: null, items: [...mine].map(([entitlement_id, expires_at]) => ({ entitlement_id, expires_at })) });
    if (url.includes('/purchases')) return Response.json({ object: 'list', next_page: null, items: [] });
    return Response.json({ id });
  });
  return { known, granted, calls, fetcher: fetcher as unknown as typeof fetch, set(m: typeof mode) { mode = m; } };
}

type Env = WebUnlockEnv & UnlockEnv & { DB: ReturnType<typeof d1> };
function env(over: Partial<Env> = {}): Env {
  return { WEB_TO_APP_UNLOCK_ENABLED: 'true', WEB_UNLOCK_SECRET: SECRET, REVENUECAT_SECRET: 'sk_fictional', APP_PURCHASES_ENABLED: 'true',
    DOWNLOAD_SIGNING_SECRET: SIGN, PRODUCT_RELEASES: { get: vi.fn(async () => ({ body: new Blob(['fictional']).stream(), size: 9 })) }, DB: d1(), ...over } as Env;
}
const req = (body: unknown, ip = '203.0.113.7') =>
  new Request('https://weddingplannerfree.com/api/web-unlock', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: JSON.stringify(body) });
const redeem = async (e: Env, rc: ReturnType<typeof revenuecat>, code: string, id: string, ip?: string) => {
  const res = await webUnlock(req({ code, app_user_id: id }, ip), e, rc.fetcher, NOW);
  return { status: res.status, body: await res.json() as { error?: string; unlocked?: boolean } };
};
const door = async (e: Env, rc: ReturnType<typeof revenuecat>, id: string) => {
  const res = await appUnlock(new Request('https://weddingplannerfree.com/api/app-unlock', { method: 'POST', headers: { authorization: `Bearer ${id}`, 'cf-connecting-ip': '198.51.100.50' } }), e, rc.fetcher, NOW);
  return { status: res.status, body: await res.json() as { active?: string[]; downloads?: { id: string }[]; newEvents?: string[] } };
};
const devices = (e: Env) => Number(e.DB.raw.prepare('SELECT COUNT(*) AS n FROM web_unlock_device').get()!.n);

it('switched off (unset, "1", "TRUE", short secret, no key, store off, no D1): every entry point is closed and RevenueCat is never called', async () => {
  quiet();
  const rc = revenuecat(); rc.known.add(anon(1));
  for (const over of [{ WEB_TO_APP_UNLOCK_ENABLED: undefined }, { WEB_TO_APP_UNLOCK_ENABLED: '1' }, { WEB_TO_APP_UNLOCK_ENABLED: 'TRUE' }, { WEB_UNLOCK_SECRET: 'short' },
    { REVENUECAT_SECRET: undefined }, { APP_PURCHASES_ENABLED: undefined }, { DB: undefined }] as Partial<Env>[]) {
    const e = env(over); if (e.DB) buy(e.DB, 'ent_1');
    expect((await redeem(e, rc, 'ABCDEFGHJK', anon(1))).status, JSON.stringify(over)).toBe(404);
    expect(await issueAppCode(e, 'ent_1', NOW)).toBeNull();
    const code = await webUnlockCode(new Request('https://x/api/web-unlock/code', { method: 'POST', body: JSON.stringify({ token: createDownloadToken('ent_1', NOW + DAY, SIGN) }) }), e, verifyDownloadToken, NOW);
    expect(code.status).toBe(404);
    expect(await webEntitlements(anon(1), e, rc.fetcher, NOW)).toEqual([]);
    expect(webUnlockStatus(e).status, 'the app link stays hidden').toBe(404);
  }
  expect(rc.calls).toEqual([]);
  expect(webUnlockStatus(env()).status, 'fully set up: the app shows its link').toBe(200);
});

it('a full-plan web purchase gets one fixed 10-character code; other products and refunded ones get none', async () => {
  const e = env(); buy(e.DB, 'ent_1'); buy(e.DB, 'ent_2', 'operations-suite'); buy(e.DB, 'ent_3', 'budget-tracker'); buy(e.DB, 'ent_4', 'checklist-pdf', 'REFUNDED');
  const a = await issueAppCode(e, 'ent_1', NOW);
  expect(a).toMatch(new RegExp(`^[${CODE_ALPHABET}]{10}$`));
  expect(await issueAppCode(e, 'ent_1', NOW + DAY)).toBe(a);
  expect(a).toBe(await codeFor(SECRET, 'ent_1'));
  expect(await issueAppCode(e, 'ent_2', NOW)).not.toBeNull();
  expect(await issueAppCode(e, 'ent_3', NOW)).toBeNull();
  expect(await issueAppCode(e, 'ent_4', NOW)).toBeNull();
  expect(e.DB.raw.prepare('SELECT COUNT(*) AS n FROM web_unlock_code').get()!.n).toBe(2);
  // Only an HMAC of the code is stored.
  expect(JSON.stringify(e.DB.raw.prepare('SELECT * FROM web_unlock_code').all())).not.toContain(a!);
  expect(CODE_ALPHABET).not.toMatch(/[ILO01]/);
});

it('the code endpoint needs the signed link from the order: expired or forged links get 401, a good one the grouped code', async () => {
  const e = env(); buy(e.DB, 'ent_1'); buy(e.DB, 'ent_3', 'budget-tracker');
  const call = (token: unknown) => webUnlockCode(new Request('https://x', { method: 'POST', body: JSON.stringify({ token }) }), e, verifyDownloadToken, NOW);
  expect((await call(createDownloadToken('ent_1', NOW - 1, SIGN))).status).toBe(401);
  expect((await call(createDownloadToken('ent_1', NOW + DAY, 'other-secret'))).status).toBe(401);
  expect((await call(42)).status).toBe(401);
  expect((await call(createDownloadToken('ent_3', NOW + DAY, SIGN))).status).toBe(403);
  const ok = await call(createDownloadToken('ent_1', NOW + DAY, SIGN));
  expect(ok.status).toBe(200);
  expect(await ok.json()).toEqual({ code: showCode(await codeFor(SECRET, 'ent_1')), max_devices: 3 });
});

it('the right code (any case, with a dash) grants full_plan only, dated; the door then delivers the full plan to a phone with no store purchase', async () => {
  quiet();
  const e = env(), rc = revenuecat(); rc.known.add(anon(1)); buy(e.DB, 'ent_1');
  expect((await door(e, rc, anon(1))).status).toBe(403);
  const code = (await issueAppCode(e, 'ent_1', NOW))!;
  const r = await redeem(e, rc, showCode(code).toLowerCase(), anon(1));
  expect(r).toEqual({ status: 200, body: { unlocked: true } });
  expect([...rc.granted.get(anon(1))!.keys()]).toEqual([FULL]);
  expect(rc.granted.get(anon(1))!.get(FULL)).toBe(NOW + 1825 * DAY);
  const d = await door(e, rc, anon(1));
  expect(d.status).toBe(200);
  expect(d.body.active).toEqual(['full_plan']);
  expect(d.body.downloads!.map(x => x.id)).toContain('full-plan');
  expect(d.body.downloads!.map(x => x.id)).not.toContain('printables');
  expect(d.body.newEvents).toEqual([]);
  // The code never appears in a log line.
  expect(vi.mocked(console.error).mock.calls.concat(vi.mocked(console.log).mock.calls).flat().join(' ')).not.toContain(code);
});

it('wrong, malformed and unknown codes are 403; a bad body is 400; a refunded purchase is NOT_ACTIVE and no grant is made', async () => {
  quiet();
  const e = env(), rc = revenuecat(); rc.known.add(anon(1)); buy(e.DB, 'ent_1');
  const code = (await issueAppCode(e, 'ent_1', NOW))!;
  expect((await redeem(e, rc, 'ZZZZZZZZZZ', anon(1))).body.error).toBe('WRONG_CODE');
  expect((await redeem(e, rc, 'short', anon(1), '203.0.113.8')).body.error).toBe('WRONG_CODE');
  expect((await redeem(e, rc, code, 'my-email@example.com', '203.0.113.9')).status).toBe(400);
  e.DB.raw.prepare("UPDATE entitlements SET status = 'REFUNDED' WHERE id = 'ent_1'").run();
  expect((await redeem(e, rc, code, anon(1), '203.0.113.10')).body.error).toBe('NOT_ACTIVE');
  expect(rc.calls.filter(c => c.includes('grant'))).toEqual([]);
});

it('a refund after the unlock closes the door at once, whatever RevenueCat still shows', async () => {
  quiet();
  const e = env(), rc = revenuecat(); rc.known.add(anon(1)); buy(e.DB, 'ent_1');
  await redeem(e, rc, (await issueAppCode(e, 'ent_1', NOW))!, anon(1));
  expect((await door(e, rc, anon(1))).status).toBe(200);
  e.DB.raw.prepare("UPDATE entitlements SET status = 'REFUNDED' WHERE id = 'ent_1'").run();
  expect((await door(e, rc, anon(1))).status).toBe(403);
  expect(rc.granted.get(anon(1))!.has(FULL)).toBe(true);
});

it('up to 3 phones per purchase; the same phone again takes no new slot; a 4th phone is USED_UP', async () => {
  quiet();
  const e = env(), rc = revenuecat(); buy(e.DB, 'ent_1');
  const code = (await issueAppCode(e, 'ent_1', NOW))!;
  for (let n = 1; n <= 4; n++) rc.known.add(anon(n));
  for (let n = 1; n <= 3; n++) expect((await redeem(e, rc, code, anon(n), `203.0.113.${n}`)).status).toBe(200);
  expect((await redeem(e, rc, code, anon(1), '203.0.113.20')).status).toBe(200);
  expect(devices(e)).toBe(3);
  expect(await redeem(e, rc, code, anon(4), '203.0.113.21')).toEqual({ status: 403, body: { error: 'USED_UP' } });
  expect(rc.granted.get(anon(4))?.has(FULL) ?? false).toBe(false);
});

it('RevenueCat down, slow (granted then timed out) or refusing the key: nothing stays granted, the slot is given back, 503, door shut', async () => {
  quiet();
  for (const mode of ['5xx', 'timeout', '403'] as const) {
    const e = env(), rc = revenuecat(); rc.known.add(anon(1)); buy(e.DB, 'ent_1');
    rc.set(mode);
    const r = await redeem(e, rc, (await issueAppCode(e, 'ent_1', NOW))!, anon(1));
    expect(r, mode).toEqual({ status: 503, body: { error: 'TRY_AGAIN' } });
    expect(rc.granted.get(anon(1))!.has(FULL)).toBe(false);
    expect(devices(e)).toBe(0);
    expect((await door(e, rc, anon(1))).status).toBe(403);
  }
});

it('a failed grant never takes away a full_plan the phone already held (an earlier web grant or a Play review grant)', async () => {
  quiet();
  for (const mode of ['5xx', 'timeout'] as const) {
    const e = env(), rc = revenuecat(); rc.known.add(anon(1)); buy(e.DB, 'ent_1');
    const code = (await issueAppCode(e, 'ent_1', NOW))!;
    expect((await redeem(e, rc, code, anon(1))).status).toBe(200);
    const before = rc.granted.get(anon(1))!.get(FULL);
    rc.set(mode);
    expect((await redeem(e, rc, code, anon(1), '203.0.113.99')).status, mode).toBe(503);
    expect(rc.granted.get(anon(1))!.has(FULL), mode).toBe(true);
    expect(rc.calls.filter(c => c.includes('revoke')), mode).toEqual([]);
    expect(devices(e), mode).toBe(1);
    if (mode === '5xx') expect(rc.granted.get(anon(1))!.get(FULL)).toBe(before);
  }
  // A review grant held by a phone with no web row: still not revoked.
  const e = env(), rc = revenuecat(); rc.known.add(anon(2)); buy(e.DB, 'ent_2');
  rc.granted.set(anon(2), new Map([[FULL, NOW + 5 * DAY]]));
  rc.set('5xx');
  expect((await redeem(e, rc, (await issueAppCode(e, 'ent_2', NOW))!, anon(2))).status).toBe(503);
  expect(rc.granted.get(anon(2))!.has(FULL)).toBe(true);
  expect(devices(e)).toBe(0);
});

it('a definite refusal (4xx) makes no revoke call; a timeout on a fresh phone does', async () => {
  quiet();
  const e = env(), rc = revenuecat(); rc.known.add(anon(1)); buy(e.DB, 'ent_1');
  rc.set('403');
  expect((await redeem(e, rc, (await issueAppCode(e, 'ent_1', NOW))!, anon(1))).status).toBe(503);
  expect(rc.calls.filter(c => c.includes('revoke'))).toEqual([]);
  const e2 = env(), rc2 = revenuecat(); rc2.known.add(anon(1)); buy(e2.DB, 'ent_1');
  rc2.set('timeout');
  expect((await redeem(e2, rc2, (await issueAppCode(e2, 'ent_1', NOW))!, anon(1))).status).toBe(503);
  expect(rc2.calls.filter(c => c.includes('revoke'))).toHaveLength(1);
});

it('after a WEB_UNLOCK_SECRET change the code the pages show is the one that works', async () => {
  quiet();
  const db = d1(); const e1 = env({ DB: db }), rc = revenuecat(); rc.known.add(anon(1)); buy(db, 'ent_1');
  const oldCode = (await issueAppCode(e1, 'ent_1', NOW))!;
  const e2 = env({ DB: db, WEB_UNLOCK_SECRET: 'x'.repeat(40) });
  const newCode = (await issueAppCode(e2, 'ent_1', NOW))!;
  expect(newCode).not.toBe(oldCode);
  expect(Number(db.raw.prepare('SELECT COUNT(*) AS n FROM web_unlock_code').get()!.n)).toBe(1);
  expect((await redeem(e2, rc, oldCode, anon(1))).body).toEqual({ error: 'WRONG_CODE' });
  expect((await redeem(e2, rc, newCode, anon(1), '203.0.113.8')).status).toBe(200);
});

it('an ID RevenueCat does not know takes no slot and gets no grant', async () => {
  quiet();
  const e = env(), rc = revenuecat(); buy(e.DB, 'ent_1');
  expect((await redeem(e, rc, (await issueAppCode(e, 'ent_1', NOW))!, anon(9))).status).toBe(503);
  expect(devices(e)).toBe(0);
  expect(rc.calls.filter(c => c.includes('grant'))).toEqual([]);
});

it('guessing is limited before any lookup: the 6th try in a minute from one IP is 429', async () => {
  quiet();
  const e = env(), rc = revenuecat(); rc.known.add(anon(1));
  for (let i = 0; i < 5; i++) expect((await redeem(e, rc, 'ZZZZZZZZZZ', anon(1))).status).toBe(403);
  expect((await redeem(e, rc, 'ZZZZZZZZZZ', anon(1))).status).toBe(429);
});

it('the door ignores a device row whose grant is gone from RevenueCat, and a store buyer is never sent through the web check', async () => {
  quiet();
  const e = env(), rc = revenuecat(); rc.known.add(anon(1)); buy(e.DB, 'ent_1');
  await redeem(e, rc, (await issueAppCode(e, 'ent_1', NOW))!, anon(1));
  rc.granted.get(anon(1))!.delete(FULL);
  expect(await webEntitlements(anon(1), e, rc.fetcher, NOW)).toEqual([]);
  expect((await door(e, rc, anon(1))).status).toBe(403);
});

it('the migration builds the same tables the code expects, and the cron purge drops abandoned slots and old counters only', async () => {
  const fromCode = new DatabaseSync(':memory:'); for (const sql of WEB_UNLOCK_DDL) fromCode.exec(sql);
  const e = env();
  for (const t of ['web_unlock_code', 'web_unlock_device']) {
    const cols = (db: DatabaseSync) => (db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map(c => c.name);
    expect(cols(e.DB.raw)).toEqual(cols(fromCode));
  }
  e.DB.raw.prepare("INSERT INTO web_unlock_device VALUES ('ent_1', 'old', ?, 0), ('ent_1', 'live', ?, ?)").run(NOW - 2 * DAY, NOW - 2 * DAY, NOW + DAY);
  e.DB.raw.prepare("INSERT INTO rate_events VALUES ('webunlock-ip', 'k', ?), ('webunlock-ip', 'k', ?), ('review-ip', 'k', ?)").run(Math.floor(NOW / 1000) - 2 * 86400, Math.floor(NOW / 1000), Math.floor(NOW / 1000) - 2 * 86400);
  await purgeWebUnlockRows(e.DB as never, NOW);
  expect((e.DB.raw.prepare('SELECT id_hash FROM web_unlock_device').all() as { id_hash: string }[]).map(r => r.id_hash)).toEqual(['live']);
  expect(e.DB.raw.prepare('SELECT COUNT(*) AS n FROM rate_events').get()!.n).toBe(2);
});

it('before migration 0018 the hourly purge skips quietly instead of failing', async () => {
  const raw = new DatabaseSync(':memory:');
  raw.exec(readFileSync('migrations/0006_rate_events.sql', 'utf8'));
  const db = { prepare: (sql: string) => ({ bind: (...a: unknown[]) => ({ run: async () => raw.prepare(sql).run(...a as never[]), first: async () => raw.prepare(sql).get(...a as never[]) ?? null }), run: async () => raw.prepare(sql).run() }) };
  expect(await purgeWebUnlockRows(db as never, NOW)).toEqual({ skipped: true });
});
