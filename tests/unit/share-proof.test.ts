import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { planShare, purgeExpiredShares, SHARE_LIFE_MS, SHARE_PROOF_LIMIT } from '@/lib/plan-share';
import { confirmedNewEvents } from '@/lib/app-unlock';
import { ENTITLEMENT_IDS, reviewIdHash } from '@/lib/review-unlock';
import type { ShareEnv } from '@/lib/share-proof';
import { webIdHash } from '@/lib/web-unlock';
import { anon, purchase, revenueCat, SECRET, shareDb, shareEnv, SIGNING, type Purchase } from '../helpers/share-env';

let store: ReturnType<typeof shareDb>;
let rc: ReturnType<typeof revenueCat>;
let raw: DatabaseSync;
let env: ShareEnv;
const now = Date.parse('2026-12-01T12:00:00Z');
const cipher = Buffer.alloc(40, 17).toString('base64');
const bride = anon(1);
let ip = 0;
/** The owner secret of each share made in a test, as the phone that made it would hold it. */
const secrets = new Map<string, string>();

type Opts = { buyer?: string | null; id?: string; body?: object; at?: number; env?: ShareEnv; ip?: string };
function call(method: string, { buyer = bride, id, body = { ciphertext: cipher }, at = now, env: e = env, ip: from }: Opts = {}) {
  return planShare(new Request('https://weddingplannerfree.com/api/plan-share' + (id ? `?id=${id}` : ''), {
    method, headers: { 'cf-connecting-ip': from ?? `198.51.100.${++ip % 250}`, ...(buyer ? { authorization: `Bearer ${buyer}` } : {}), ...(id && secrets.has(id) ? { 'x-share-secret': secrets.get(id)! } : {}) },
    ...(method === 'POST' || method === 'PUT' ? { body: JSON.stringify(body) } : {}),
  }), e, rc.upstream, at);
}
async function create(o: Opts = {}) {
  const res = await call('POST', o);
  if (res.status === 201) { const made = (await res.clone().json()) as { id: string; secret: string }; secrets.set(made.id, made.secret); }
  return res;
}
const renew = (id: string, o: Opts = {}) => call('PATCH', { ...o, id });
const read = (id: string, at = now) => call('GET', { id, at, buyer: null });
const shares = () => Number(raw.prepare('SELECT count(*) AS n FROM app_plan_shares').get()!.n);
const expiry = (id: string) => Number(raw.prepare('SELECT expires_at FROM app_plan_shares WHERE id = ?').get(id)!.expires_at);
const owns = (buyer: string, ...list: Purchase[]) => rc.buyers.set(buyer, list);
/** The token the app unlock hands the phone for one verified extra-event purchase. */
const newEventToken = async (id: string) =>
  (await confirmedNewEvents([{ id, storeId: id, product: 'dw_new_event', store: 'app_store', environment: 'production', status: 'owned', purchasedAt: 0 }], now))[0];
async function shared(o: Opts = {}) {
  const res = await create(o);
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}
const answer = async (res: Response) => ({ status: res.status, code: ((await res.json()) as { code?: string }).code });
const NOT_BOUGHT = { status: 403, code: 'not_bought' };
const UNCHECKED = { status: 503, code: 'purchase_unchecked' };

beforeEach(() => { store = shareDb(); raw = store.raw; rc = revenueCat(); env = shareEnv(store.db); owns(bride, purchase(1)); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { raw.close(); vi.restoreAllMocks(); });

it('refuses a phone that only says it paid', async () => {
  const claim = { ciphertext: cipher, paid: true, entitlements: ['full_plan'] };
  for (const buyer of [null, 'bride@example.com', '$RCAnonymousID:short']) expect(await answer(await create({ buyer, body: claim }))).toEqual(NOT_BOUGHT);
  expect(rc.calls).toBe(0);
  expect(await answer(await create({ buyer: anon(99), body: claim }))).toEqual(NOT_BOUGHT); // RevenueCat: unknown customer
  owns(anon(98));
  expect(await answer(await create({ buyer: anon(98), body: claim }))).toEqual(NOT_BOUGHT);
  expect(shares()).toBe(0);
});

it('refuses a sandbox purchase in production, even while unlocking allows sandbox for store review', async () => {
  owns(bride, purchase(1, { environment: 'sandbox' }));
  expect(await answer(await create({ env: { ...env, APP_SANDBOX_PURCHASES: 'true' } }))).toEqual(NOT_BOUGHT);
  expect(shares()).toBe(0);
  expect((await create({ env: { ...env, APP_SHARING_SANDBOX: 'true' } })).status).toBe(201);
});

it('refuses refunded, free-granted, test-store, other-product and future-dated purchases', async () => {
  for (const over of [{ status: 'refunded' }, { store: 'promotional' }, { store: 'test_store' }, { product_id: 'prod_event' }, { purchased_at: now + 86400000 }]) {
    owns(bride, purchase(1, over));
    expect(await answer(await create()), JSON.stringify(over)).toEqual(NOT_BOUGHT);
  }
  expect(shares()).toBe(0);
});

it('ends the share when the purchase behind it is refunded', async () => {
  const id = await shared();
  owns(bride, purchase(1, { status: 'refunded' }));
  expect(await answer(await renew(id))).toEqual({ status: 410, code: 'refunded' });
  expect((await read(id)).status).toBe(404);
  expect(Number(raw.prepare('SELECT count(*) AS n FROM app_share_owners').get()!.n)).toBe(0);
});

it('never ends a share for a purchase that is only missing from the answer', async () => {
  const id = await shared();
  const before = expiry(id);
  for (const list of [[], undefined]) {
    if (list) owns(bride, ...list); else rc.buyers.delete(bride);
    expect(await answer(await renew(id, { at: now + 86400000 }))).toEqual(NOT_BOUGHT);
  }
  expect(expiry(id)).toBe(before);
  expect((await read(id)).status).toBe(200);
});

const outages: [string, () => Partial<ShareEnv> | void][] = [
  ['network down', () => { rc.fail = () => Promise.reject(new TypeError('fetch failed')); }],
  ['RevenueCat 500', () => { rc.fail = () => new Response('', { status: 500 }); }],
  ['rate limited', () => { rc.fail = () => new Response('', { status: 429 }); }],
  ['key refused', () => { rc.fail = () => new Response('', { status: 401 }); }],
  ['key forbidden', () => { rc.fail = () => new Response('', { status: 403 }); }],
  ['products missing', () => { rc.fail = url => url.includes('/products') ? new Response('', { status: 404 }) : undefined; }],
  ['partial list', () => { rc.fail = () => Response.json({ items: [], next_page: '/v2/next' }); }],
  ['answer with no list', () => { rc.fail = () => Response.json({}); }],
  ['not JSON', () => { rc.fail = () => new Response('<html>'); }],
  ['no key', () => ({ REVENUECAT_SECRET: undefined })],
  ['purchases off', () => ({ APP_PURCHASES_ENABLED: undefined })],
  ['no signing secret', () => ({ DOWNLOAD_SIGNING_SECRET: undefined })],
];
it.each(outages)('%s: refuses a new share as "could not check" and leaves a live one alone', async (_name, breakIt) => {
  const id = await shared();
  const before = expiry(id);
  const broken = { ...env, ...breakIt() };
  owns(anon(2), purchase(2));
  expect(await answer(await create({ buyer: anon(2), env: broken }))).toEqual(UNCHECKED);
  expect(await answer(await renew(id, { env: broken, at: now + 86400000 }))).toEqual(UNCHECKED);
  expect(shares()).toBe(1);
  expect(expiry(id)).toBe(before);
  expect((await read(id)).status).toBe(200);
});

it('holds one live share per purchase, and replacing it kills the old link', async () => {
  const first = await shared();
  expect(await answer(await create())).toEqual({ status: 409, code: 'already_shared' });
  // The same store purchase restored on a new phone arrives under a new buyer id and record id.
  owns(anon(2), purchase(1, { id: 'purch_rc_restored' }));
  expect(await answer(await create({ buyer: anon(2) }))).toEqual({ status: 409, code: 'already_shared' });
  const second = await shared({ body: { ciphertext: cipher, replace: true } });
  expect((await read(first)).status).toBe(404);
  expect((await read(second)).status).toBe(200);
  expect(shares()).toBe(1);
});

it('gives a buyer with both the full plan and the planner one share, and a refund of one moves it', async () => {
  const planner = purchase(2, { product_id: 'prod_planner' });
  owns(bride, planner);
  const id = await shared();
  owns(bride, purchase(1), planner); // the full plan sorts first, the share is held by the planner
  expect((await create()).status).toBe(409);
  owns(bride, purchase(1), { ...planner, status: 'refunded' });
  expect((await renew(id)).status).toBe(200);
  expect((await create()).status).toBe(409);
  owns(bride, { ...purchase(1), status: 'refunded' }, { ...planner, status: 'refunded' });
  expect((await renew(id)).status).toBe(410);
});

it('moves a refunded share past a dead owner row, and ends it if the other purchase already shares', async () => {
  const planner = purchase(2, { product_id: 'prod_planner' });
  const id = await shared();
  owns(anon(2), planner);
  const other = await shared({ buyer: anon(2) });
  owns(bride, { ...purchase(1), status: 'refunded' }, planner);
  raw.prepare('UPDATE app_plan_shares SET expires_at = ? WHERE id = ?').run(now - 1, other); // dead, not yet swept
  expect((await renew(id)).status).toBe(200);
  owns(anon(3), purchase(3));
  const third = await shared({ buyer: anon(3) });
  owns(bride, { ...planner, status: 'refunded' }, purchase(3));
  expect((await renew(id)).status).toBe(410);
  expect((await read(third)).status).toBe(200);
});

it('lets only one of two creates at once through', async () => {
  const results = await Promise.all([create(), create()]);
  expect(results.map(r => r.status).sort()).toEqual([201, 409]);
  expect(shares()).toBe(1);
});

it('renews up to the last millisecond of the 90 days, and not from the end of it', async () => {
  const id = await shared();
  expect(expiry(id)).toBe(now + SHARE_LIFE_MS);
  const lastMoment = now + SHARE_LIFE_MS - 1;
  const res = await renew(id, { at: lastMoment });
  expect(await res.json()).toEqual({ expiresAt: lastMoment + SHARE_LIFE_MS });
  expect((await read(id, lastMoment + SHARE_LIFE_MS - 1)).status).toBe(200);
  expect((await renew(id, { at: lastMoment + SHARE_LIFE_MS })).status).toBe(404);
  expect((await read(id, lastMoment + SHARE_LIFE_MS)).status).toBe(404);
  expect((await create({ at: lastMoment + SHARE_LIFE_MS })).status).toBe(201); // an ended share frees the purchase
});

it('stops frees the purchase, and another buyer cannot renew the share', async () => {
  const id = await shared();
  owns(anon(2), purchase(2, { status: 'refunded' }));
  expect(await answer(await renew(id, { buyer: anon(2) }))).toEqual(NOT_BOUGHT);
  expect((await renew(id, { buyer: null })).status).toBe(403);
  expect((await read(id)).status).toBe(200);
  expect((await call('DELETE', { id })).status).toBe(200);
  expect((await create()).status).toBe(201);
});

it('lets an extra event be shared only by a full-plan buyer with that event', async () => {
  const event = purchase(5, { product_id: 'prod_event' });
  const token = await newEventToken(event.id);
  expect(token).toMatch(/^[a-f0-9]{64}$/);
  owns(bride, purchase(1), event);
  const plan = await shared();
  const extra = await shared({ body: { ciphertext: cipher, event: token } });
  expect((await create({ body: { ciphertext: cipher, event: token } })).status).toBe(409);
  expect((await create({ body: { ciphertext: cipher, event: 'f'.repeat(64) } })).status).toBe(403);
  owns(anon(2), purchase(6, { product_id: 'prod_event' }));
  expect((await create({ buyer: anon(2), body: { ciphertext: cipher, event: await newEventToken('purch_rc_6') } })).status).toBe(403);
  owns(bride, purchase(1), { ...event, status: 'refunded' });
  expect((await renew(extra)).status).toBe(410);
  expect((await renew(plan)).status).toBe(200);
});

it('accepts a paid web purchase, waits when RevenueCat cannot be read, and ends it on refund', async () => {
  const buyer = anon(7);
  const web = { ...env, WEB_TO_APP_UNLOCK_ENABLED: 'true', WEB_UNLOCK_SECRET: 'w'.repeat(40) };
  raw.exec(`INSERT INTO orders (id, stripe_session_id, sku, product_id, customer_email, payment_status) VALUES ('o7', 'cs_7', 'SKU', 'dw_full_plan', 'test@example.com', 'paid');
    INSERT INTO entitlements (id, order_id, sku, product_id, customer_email, release_key, status) VALUES ('ent7', 'o7', 'SKU', 'dw_full_plan', 'test@example.com', 'k', 'ACTIVE')`);
  raw.prepare('INSERT INTO web_unlock_device (entitlement_id, id_hash, granted_at, expires_at) VALUES (?, ?, ?, ?)')
    .run('ent7', await webIdHash(web.WEB_UNLOCK_SECRET, buyer), now, now + 365 * 86400000);
  rc.entitled.set(buyer, [{ entitlement_id: ENTITLEMENT_IDS.full_plan, expires_at: now + 365 * 86400000 }]);
  const id = await shared({ buyer, env: web });
  rc.fail = url => url.includes('/active_entitlements') ? new Response('', { status: 500 }) : undefined;
  expect(await answer(await renew(id, { buyer, env: web }))).toEqual(UNCHECKED);
  rc.fail = undefined;
  raw.exec("UPDATE entitlements SET status = 'REVOKED' WHERE id = 'ent7'");
  expect(await answer(await renew(id, { buyer, env: web }))).toEqual({ status: 410, code: 'refunded' });
});

it('accepts a live store-review grant, so a reviewer can try sharing', async () => {
  const reviewer = anon(8);
  const review = { REVIEW_CODE: '4829103756', REVIEW_CODE_VERSION: 'v1', REVIEW_UNTIL: new Date(now + 86400000).toISOString(), REVIEW_HASH_SECRET: 'h'.repeat(40) };
  const reviewing = { ...env, ...review };
  owns(reviewer);
  rc.entitled.set(reviewer, [{ entitlement_id: ENTITLEMENT_IDS.full_plan, expires_at: now + 86400000 }]);
  // The entitlement alone, with no grant row, is not proof.
  expect((await create({ buyer: reviewer, env: reviewing })).status).toBe(403);
  raw.prepare('INSERT INTO review_grant (window_id, id_hash, granted_at, expires_at) VALUES (?, ?, ?, ?)')
    .run('v1', await reviewIdHash(reviewing, reviewer), now, now + 86400000);
  expect((await create({ buyer: reviewer, env: reviewing })).status).toBe(201);
});

it('answers "couldn\'t check", never "not bought", when the store-reviewer grant cannot be read', async () => {
  const reviewer = anon(8);
  const reviewing = { ...env, REVIEW_CODE: '4829103756', REVIEW_CODE_VERSION: 'v1', REVIEW_UNTIL: new Date(now + 86400000).toISOString(), REVIEW_HASH_SECRET: 'h'.repeat(40) };
  owns(reviewer);
  raw.prepare('INSERT INTO review_grant (window_id, id_hash, granted_at, expires_at) VALUES (?, ?, ?, ?)')
    .run('v1', await reviewIdHash(reviewing, reviewer), now, now + 86400000);
  rc.fail = url => url.includes('/active_entitlements') ? new Response('', { status: 500 }) : undefined;
  expect(await answer(await create({ buyer: reviewer, env: reviewing }))).toEqual(UNCHECKED);
  rc.fail = undefined;
  raw.exec('DROP TABLE review_grant');
  expect(await answer(await create({ buyer: reviewer, env: reviewing }))).toEqual(UNCHECKED);
  expect(shares()).toBe(0);
});

it('keeps buyer ids, keys and purchase ids out of the database, the replies and the logs', async () => {
  const logged: string[] = [];
  for (const k of ['log', 'warn', 'error', 'info'] as const) vi.spyOn(console, k).mockImplementation((...a: unknown[]) => { logged.push(a.map(String).join(' ')); });
  const replies: string[] = [];
  const res = await create(); replies.push(await res.clone().text());
  const id = ((await res.json()) as { id: string }).id;
  replies.push(await (await create()).text(), await (await renew(id)).text());
  rc.fail = () => Promise.reject(new Error(`${bride} ${SECRET}`));
  replies.push(await (await renew(id)).text(), await (await create()).text());
  rc.fail = () => new Response('', { status: 401 });
  replies.push(await (await renew(id)).text());
  const rows = ['app_plan_shares', 'app_share_owners', 'rate_events'].map(t => JSON.stringify(raw.prepare(`SELECT * FROM ${t}`).all()));
  // The phone's secret is stored only as a hash and never logged.
  expect([...logged, ...rows].join('\n')).not.toContain(secrets.get(id));
  const seen = [...logged, ...replies, ...rows].join('\n');
  expect(logged.length).toBeGreaterThan(0);
  for (const secret of ['RCAnonymousID', bride.split(':')[1], SECRET, SIGNING, 'purch_rc_', 'GPA.store-order']) expect(seen).not.toContain(secret);
});

it('limits purchase checks per connection', async () => {
  const from = '203.0.113.200';
  for (let i = 0; i < SHARE_PROOF_LIMIT.max; i++) expect((await create({ buyer: anon(50), ip: from })).status).toBe(403);
  const calls = rc.calls;
  expect((await create({ ip: from })).status).toBe(429);
  expect(rc.calls).toBe(calls);
});

it('sweeps owner rows with their shares, and still sweeps before migration 0019', async () => {
  await shared();
  await purgeExpiredShares(store.db, now + SHARE_LIFE_MS);
  expect(Number(raw.prepare('SELECT count(*) AS n FROM app_share_owners').get()!.n)).toBe(0);
  await shared({ at: now + SHARE_LIFE_MS });
  raw.exec('DROP TABLE app_share_owners');
  await expect(purgeExpiredShares(store.db, now + 3 * SHARE_LIFE_MS)).resolves.toEqual({ deleted: 1 });
});

it('stays off without the sharing switch, without asking RevenueCat', async () => {
  for (const method of ['POST', 'PATCH']) expect((await call(method, { id: 'a'.repeat(64), env: { ...env, APP_SHARING_ENABLED: undefined } })).status).toBe(503);
  expect(rc.calls).toBe(0);
});

describe('a replaced signing secret', () => {
  const NEXT = 'a-new-signing-secret-for-share-tests-9876543210';
  const rotated = (): ShareEnv => ({ ...env, DOWNLOAD_SIGNING_SECRET: NEXT, DOWNLOAD_SIGNING_SECRET_PREVIOUS: SIGNING });
  const holder = (id: string) => String(raw.prepare('SELECT purchase_hash FROM app_share_owners WHERE share_id = ?').get(id)!.purchase_hash);

  it('keeps the share with its owner: renewal works and the hash moves to the new secret', async () => {
    const id = await shared();
    const before = holder(id);
    expect((await renew(id, { env: rotated() })).status).toBe(200);
    expect(holder(id)).not.toBe(before);
    // Once moved, the previous value can be deleted.
    expect((await renew(id, { env: { ...env, DOWNLOAD_SIGNING_SECRET: NEXT } })).status).toBe(200);
  });

  it('lets an invitation sent before the replacement open its own plan', async () => {
    const id = await shared();
    for (const after of [rotated(), { ...env, DOWNLOAD_SIGNING_SECRET: NEXT }]) {
      const res = await call('GET', { id, env: after, buyer: null });
      expect((await res.json()) as { ciphertext: string }).toMatchObject({ ciphertext: cipher });
    }
    expect((await call('POST', { id, env: rotated(), buyer: null })).status).toBe(201);
  });

  it('still allows one live share per purchase', async () => {
    const id = await shared();
    expect(await answer(await create({ env: rotated() }))).toEqual({ status: 409, code: 'already_shared' });
    expect(shares()).toBe(1);
    expect(holder(id)).toBeTruthy();
  });

  it('ends the old link when the owner invites again', async () => {
    const old = await shared();
    const next = await shared({ env: rotated(), body: { ciphertext: cipher, replace: true } });
    expect(shares()).toBe(1);
    expect((await read(old)).status).toBe(404);
    expect((await read(next)).status).toBe(200);
  });

  it('moves nobody else\'s share', async () => {
    const id = await shared();
    const before = holder(id);
    const other = anon(2);
    owns(other, purchase(2));
    expect((await create({ buyer: other, env: rotated() })).status).toBe(201);
    expect(holder(id)).toBe(before);
    expect(shares()).toBe(2);
  });

  it('ends a refunded share under the new secret', async () => {
    const id = await shared();
    owns(bride, purchase(1, { status: 'refunded' }));
    expect((await renew(id, { env: rotated() })).status).toBe(410);
    expect(shares()).toBe(0);
  });
});
