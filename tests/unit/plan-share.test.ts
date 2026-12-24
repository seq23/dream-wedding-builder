import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { planShare, purgeExpiredShares, SHARE_MAX_BYTES, SHARE_DAILY_REQUESTS, SHARE_DAILY_WRITES, SHARE_IP_LIMIT, SHARE_IP_DAY_LIMIT, SHARE_DAY_LIMIT, SHARE_STOP_LIMIT, SHARE_INVITE_MS } from '@/lib/plan-share';
import { anon, purchase, revenueCat, shareDb, shareEnv } from '../helpers/share-env';

let store: ReturnType<typeof shareDb>;
let rc: ReturnType<typeof revenueCat>;
let raw: DatabaseSync;
let buyers = 0;
const secrets = new Map<string, string>();
const now = Date.parse('2026-11-11T06:00:00Z');
const cipher = Buffer.alloc(40, 17).toString('base64');
const db = () => store.db;
/** Every create is made by a new buyer who owns one purchase: a purchase holds one share. */
function request(method = 'POST', id = '', body: unknown = { ciphertext: cipher }, ip = '203.0.113.1') {
  const buyer = anon(++buyers);
  if (method === 'POST') rc.buyers.set(buyer, [purchase(buyers)]);
  return new Request('https://weddingplannerfree.com/api/plan-share' + (id ? '?id=' + id : ''), {
    method, headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip, authorization: `Bearer ${buyer}`, ...(secrets.has(id) ? { 'x-share-secret': secrets.get(id)! } : {}) },
    ...(method === 'GET' || method === 'DELETE' ? {} : { body: JSON.stringify(body) })
  });
}
const call = (req: Request, time = now) => planShare(req, shareEnv(db()), rc.upstream, time);
async function create(time = now) {
  const made = (await (await call(request(), time)).json()) as { id: string; revision: number; secret: string };
  secrets.set(made.id, made.secret);
  return made;
}
beforeEach(() => { store = shareDb(); raw = store.raw; rc = revenueCat(); });
afterEach(() => raw.close());

it('is off by default and never writes without a migration', async () => {
  expect((await planShare(request(), shareEnv(db(), { APP_SHARING_ENABLED: undefined }), rc.upstream, now)).status).toBe(503);
  expect(raw.prepare('SELECT COUNT(*) AS n FROM app_plan_shares').get()?.n).toBe(0);
  raw.exec('DROP TABLE app_plan_shares');
  expect((await call(request())).status).toBe(503);
});
it('stores only opaque content under distinct random ids; read, compare-and-swap and revoke work', async () => {
  const first = await create(); const second = await create();
  expect(first.id).toMatch(/^[a-f0-9]{64}$/); expect(second.id).not.toBe(first.id);
  expect(await (await call(request('GET', first.id))).json()).toEqual({ ciphertext: cipher, revision: 1 });
  expect((await call(request('PUT', first.id, { ciphertext: cipher, revision: 1 }))).status).toBe(200);
  expect((await call(request('PUT', first.id, { ciphertext: cipher, revision: 1 }))).status).toBe(409);
  expect((await (await call(request('GET', first.id))).json()).revision).toBe(2);
  expect((await call(request('DELETE', first.id))).status).toBe(200);
  expect((await call(request('GET', first.id))).status).toBe(404);
  expect((await call(request('GET', second.id))).status).toBe(200);
  expect(JSON.stringify(raw.prepare('SELECT * FROM rate_events').all())).not.toContain('203.0.113.1');
});
it('unknown and expired ids have the same response; malformed and plaintext bodies are refused', async () => {
  const { id } = await create();
  const unknown = await call(request('GET', 'f'.repeat(64)));
  const expired = await call(request('GET', id), now + 91 * 86400000);
  expect(unknown.status).toBe(404); expect(expired.status).toBe(404);
  expect(await unknown.json()).toEqual(await expired.json());
  expect((await call(request('POST', '', { ciphertext: 'private wedding text' }))).status).toBe(400);
  expect((await call(request('POST', '', null))).status).toBe(400);
});
it('enforces the size cap on streamed bytes even without content-length, including multibyte input', async () => {
  const huge = request('POST', '', { ciphertext: 'é'.repeat(SHARE_MAX_BYTES / 2) });
  expect(huge.headers.has('content-length')).toBe(false);
  expect((await call(huge)).status).toBe(413);
  const claimed = request(); claimed.headers.set('content-length', String(SHARE_MAX_BYTES + 1));
  expect((await call(claimed)).status).toBe(413);
  expect(raw.prepare('SELECT COUNT(*) AS n FROM app_plan_shares').get()?.n).toBe(0);
});
it('caps each connection and each global day; the next day reopens', async () => {
  const { id } = await create();
  for (let i = 1; i < SHARE_IP_LIMIT.max; i++) expect((await call(request('GET', 'f'.repeat(64)))).status).toBe(404);
  expect((await call(request())).status).toBe(429);
  expect((await call(request('POST', '', { ciphertext: cipher }, '203.0.113.2'))).status).toBe(201);
  raw.prepare('UPDATE app_share_capacity SET requests = ?').run(SHARE_DAILY_REQUESTS);
  expect((await call(request('GET', id, undefined, '203.0.113.2'))).status).toBe(429);
  raw.prepare('UPDATE app_share_capacity SET requests = 0, writes = ?').run(SHARE_DAILY_WRITES);
  expect((await call(request('POST', '', { ciphertext: cipher }, '203.0.113.2'))).status).toBe(429);
  expect((await call(request('POST', '', { ciphertext: cipher }), now + 86400000)).status).toBe(201);
});

it('caller refusal leaves both daily counters unchanged', async () => {
  for (let i = 0; i < SHARE_IP_LIMIT.max; i++) await call(request('GET', 'f'.repeat(64)));
  const before = raw.prepare('SELECT * FROM app_share_capacity').get();
  expect((await call(request())).status).toBe(429);
  expect(raw.prepare('SELECT * FROM app_share_capacity').get()).toEqual(before);
});
it('retention sweep removes expired ciphertext without any new request and keeps live shares', async () => {
  const expired = await create();
  const live = await create();
  raw.prepare('UPDATE app_plan_shares SET expires_at = ? WHERE id = ?').run(now, expired.id);
  raw.prepare('INSERT INTO app_share_capacity VALUES (?, 1, 1)').run('2026-11-08');
  expect(await purgeExpiredShares(db(), now)).toEqual({ deleted: 1 });
  expect(raw.prepare('SELECT id FROM app_plan_shares').all()).toEqual([{ id: live.id }]);
  expect(raw.prepare('SELECT share_id FROM app_share_secrets').all()).toEqual([{ share_id: live.id }]);
  expect(raw.prepare('SELECT day FROM app_share_capacity').all()).toEqual([{ day: '2026-11-11' }]);
});

type Ask = { id?: string; secret?: string; ip?: string; at?: number; revision?: number; buyer?: string; body?: object };
function ask(method: string, { id, secret, ip = '198.51.100.9', at = now, revision, buyer, body }: Ask = {}) {
  const query = id ? `?id=${id}${revision === undefined ? '' : `&revision=${revision}`}` : '';
  return call(new Request('https://weddingplannerfree.com/api/plan-share' + query, {
    method, headers: { 'cf-connecting-ip': ip, ...(secret ? { 'x-share-secret': secret } : {}), ...(buyer ? { authorization: `Bearer ${buyer}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }), at);
}
const join = async (id: string, at = now) => {
  const res = await ask('POST', { id, at });
  return { status: res.status, ...(await res.json() as { secret?: string; code?: string }) };
};
const counters = () => raw.prepare('SELECT requests, writes FROM app_share_capacity').get();
const used = (id: string) => raw.prepare('SELECT used FROM app_share_secrets WHERE share_id = ?').get(id)?.used;
const stored = () => {
  const n = raw.prepare('SELECT count(*) AS n FROM app_plan_shares').get()?.n;
  expect(raw.prepare('SELECT count(*) AS n FROM app_share_secrets').get()?.n, 'no share keeps another share\u2019s secrets behind').toBe(n);
  return n;
};

it('the first phone to join gets its own secret; the next is told the link is used; two at once, one wins', async () => {
  const owner = await create();
  const first = await join(owner.id);
  expect(first.status).toBe(201);
  expect(first.secret).toMatch(/^[a-f0-9]{64}$/); expect(first.secret).not.toBe(owner.secret);
  expect(await join(owner.id)).toMatchObject({ status: 409, code: 'link_used' });
  const other = await create();
  const both = await Promise.all([join(other.id), join(other.id)]);
  expect(both.map(r => r.status).sort()).toEqual([201, 409]);
  expect(JSON.stringify([raw.prepare('SELECT * FROM app_plan_shares').all(), raw.prepare('SELECT * FROM app_share_secrets').all()])).not.toContain(first.secret);
  expect(JSON.stringify([raw.prepare('SELECT * FROM app_plan_shares').all(), raw.prepare('SELECT * FROM app_share_secrets').all()])).not.toContain(owner.secret);
});
it('an invite can be joined until the seventh day ends, not after', async () => {
  const early = await create(); const late = await create();
  expect((await join(early.id, now + SHARE_INVITE_MS - 1)).status).toBe(201);
  expect(await join(late.id, now + SHARE_INVITE_MS)).toMatchObject({ status: 410, code: 'invite_expired' });
});
it('nothing is read, written or renewed without one of the two secrets', async () => {
  const owner = await create();
  const partner = (await join(owner.id)).secret!;
  for (const secret of [undefined, 'f'.repeat(64), 'not-a-secret']) {
    expect((await ask('GET', { id: owner.id, secret })).status).toBe(404);
    expect((await ask('PUT', { id: owner.id, secret, body: { ciphertext: cipher, revision: 1 } })).status).toBe(404);
  }
  expect(stored()).toBe(1);
  expect((await ask('PATCH', { id: owner.id, secret: partner, buyer: anon(1) })).status).toBe(404);
  expect((await ask('GET', { id: owner.id, secret: partner })).status).toBe(200);
  expect((await ask('PUT', { id: owner.id, secret: partner, body: { ciphertext: cipher, revision: 1 } })).status).toBe(200);
});
it('DELETE never says whether a share exists, and only a real secret changes anything', async () => {
  const owner = await create();
  const answer = async (id: string, secret?: string) => {
    const res = await ask('DELETE', { id, secret });
    return [res.status, await res.text()];
  };
  const gone = 'e'.repeat(64);
  for (const secret of [undefined, 'f'.repeat(64), 'not-a-secret'])
    expect(await answer(owner.id, secret), `secret ${secret}`).toEqual(await answer(gone, secret));
  expect(await answer(owner.id, 'f'.repeat(64))).toEqual([200, '{"ok":true}']);
  expect((await answer(owner.id))[0]).toBe(404);
  expect((await answer(owner.id, 'not-a-secret'))[0]).toBe(404);
  expect(stored()).toBe(1);
  expect((await ask('GET', { id: owner.id, secret: owner.secret })).status).toBe(200);
});
it('a partner cannot delete: leaving ends only their access, and the used link stays used', async () => {
  const owner = await create();
  const buyer = anon(buyers);
  const partner = (await join(owner.id)).secret!;
  const state = async () => (await ask('GET', { id: owner.id, secret: owner.secret })).headers.get('x-share-partner');
  expect(await state()).toBe('joined');
  const left = await ask('DELETE', { id: owner.id, secret: partner });
  expect(await left.json()).toEqual({ ok: true, left: true });
  expect(stored()).toBe(1);
  expect(await state()).toBe('left');
  expect((await ask('GET', { id: owner.id, secret: partner })).status).toBe(404);
  expect((await ask('PUT', { id: owner.id, secret: partner, body: { ciphertext: cipher, revision: 1 } })).status).toBe(404);
  expect((await ask('DELETE', { id: owner.id, secret: partner })).status).toBe(200); // a retry of Leave
  expect((await join(owner.id)).status).toBe(409);
  // The place is free for a new link (new id), which replaces the old share.
  const next = await ask('POST', { buyer, body: { ciphertext: cipher, replace: true } });
  expect(next.status).toBe(201);
  const fresh = await next.json() as { id: string; secret: string };
  expect((await join(fresh.id)).status).toBe(201);
  expect((await ask('GET', { id: owner.id, secret: owner.secret })).status).toBe(404);
  expect((await ask('DELETE', { id: fresh.id, secret: fresh.secret })).status).toBe(200);
  expect(stored()).toBe(0);
  expect((await ask('DELETE', { id: owner.id, secret: owner.secret })).status).toBe(200); // a retry of Stop
});
it('made-up ids and wrong secrets spend neither the day\'s allowance nor the share\'s', async () => {
  const owner = await create();
  const before = counters();
  for (const id of ['f'.repeat(64), 'short']) {
    expect((await ask('GET', { id, secret: owner.secret })).status).toBe(404);
    expect((await ask('PUT', { id, secret: owner.secret, body: { ciphertext: cipher, revision: 1 } })).status).toBe(404);
    expect((await ask('POST', { id })).status).toBe(404);
    await ask('PATCH', { id, buyer: anon(1) });
    await ask('DELETE', { id });
  }
  expect((await ask('GET', { id: owner.id, secret: 'a'.repeat(64) })).status).toBe(404);
  expect((await ask('POST', { body: { ciphertext: cipher }, buyer: anon(500) })).status).toBe(403); // unpaid create
  expect(counters()).toEqual(before);
  expect(used(owner.id)).toBe(0);
});
it('one share has its own daily ceiling, which reopens the next day', async () => {
  const busy = await create(); const quiet = await create();
  raw.prepare('UPDATE app_share_secrets SET used = ?, used_day = ? WHERE share_id = ?').run(SHARE_DAY_LIMIT - 1, '2026-11-11', busy.id);
  expect((await ask('GET', { id: busy.id, secret: busy.secret })).status).toBe(200);
  const before = counters();
  expect((await ask('GET', { id: busy.id, secret: busy.secret })).status).toBe(429);
  expect(counters()).toEqual(before);
  expect((await ask('GET', { id: quiet.id, secret: quiet.secret })).status).toBe(200);
  expect((await ask('GET', { id: busy.id, secret: busy.secret, at: now + 86400000 })).status).toBe(200);
  expect(used(busy.id)).toBe(1);
});
it('one connection is stopped after its day of requests, spread out or not', async () => {
  for (let i = 0; i < SHARE_IP_DAY_LIMIT.max; i++) expect((await ask('GET', { id: 'f'.repeat(64), at: now + i * 1000 })).status).toBe(404);
  expect((await ask('GET', { id: 'f'.repeat(64), at: now + 3600_000 })).status).toBe(429);
  expect((await ask('GET', { id: 'f'.repeat(64), at: now + 3600_000, ip: '198.51.100.10' })).status).toBe(404);
}, 30000);
it('Stop still works when every allowance is used up, and keeps a per-connection limit of its own', async () => {
  const owner = await create();
  for (let i = 0; i < SHARE_IP_LIMIT.max; i++) await ask('GET', { id: 'f'.repeat(64) });
  expect((await ask('GET', { id: owner.id, secret: owner.secret })).status).toBe(429);
  raw.prepare('UPDATE app_share_capacity SET requests = ?, writes = ?').run(SHARE_DAILY_REQUESTS, SHARE_DAILY_WRITES);
  raw.prepare('UPDATE app_share_secrets SET used = ?, used_day = ?').run(SHARE_DAY_LIMIT, '2026-11-11');
  expect((await ask('DELETE', { id: owner.id, secret: owner.secret })).status).toBe(200);
  expect(stored()).toBe(0);
  for (let i = 1; i < SHARE_STOP_LIMIT.max; i++) expect((await ask('DELETE', { id: owner.id })).status).toBe(404);
  expect((await ask('DELETE', { id: owner.id })).status).toBe(429);
});
it('answers with no body when the phone already holds the latest revision', async () => {
  const owner = await create();
  const same = await ask('GET', { id: owner.id, secret: owner.secret, revision: 1 });
  expect(same.status).toBe(204); expect(await same.text()).toBe('');
  expect(same.headers.get('x-share-partner')).toBe('waiting');
  expect(Number(same.headers.get('x-share-expires'))).toBe(now + 90 * 86400000);
  await ask('PUT', { id: owner.id, secret: owner.secret, body: { ciphertext: cipher, revision: 1 } });
  const changed = await ask('GET', { id: owner.id, secret: owner.secret, revision: 1 });
  expect(changed.status).toBe(200);
  expect(await changed.json()).toEqual({ ciphertext: cipher, revision: 2 });
});
it('the sweep drops day-old sharing connection keys and nothing else from the limit table', async () => {
  await create();
  const old = Math.floor(now / 1000) - 86400;
  raw.prepare('INSERT INTO rate_events (bucket, key, at) VALUES (?, ?, ?)').run('app-share-day', 'old', old);
  raw.prepare('INSERT INTO rate_events (bucket, key, at) VALUES (?, ?, ?)').run('freshLink', 'other-owner', old);
  await purgeExpiredShares(db(), now);
  expect(raw.prepare("SELECT count(*) AS n FROM rate_events WHERE key = 'old'").get()?.n).toBe(0);
  expect(raw.prepare("SELECT count(*) AS n FROM rate_events WHERE key = 'other-owner'").get()?.n).toBe(1);
  expect(raw.prepare("SELECT count(*) AS n FROM rate_events WHERE bucket = 'app-share'").get()?.n).toBe(1);
});
it('with sharing off, the server needs neither migration 0019 nor 0020', async () => {
  const old = shareDb('0019');
  const untouched = { ...old.db, prepare: () => { throw Error('the database was read'); } } as unknown as typeof old.db;
  for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
    const res = await planShare(request(method, 'a'.repeat(64)), shareEnv(untouched, { APP_SHARING_ENABLED: undefined }), rc.upstream, now);
    expect(res.status).toBe(503);
  }
  old.raw.prepare('INSERT INTO app_plan_shares (id, ciphertext, revision, expires_at) VALUES (?, ?, 1, ?)').run('a'.repeat(64), cipher, now);
  expect(await purgeExpiredShares(old.db, now)).toEqual({ deleted: 1 });
  old.raw.close();
});
