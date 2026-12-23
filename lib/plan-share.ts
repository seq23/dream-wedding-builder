import { callerKey, takeSlot, type LimitDB } from './abuse-limits';
import { buyerId } from './app-unlock';
import { shareProof, type Proof, type ShareEnv } from './share-proof';

// 256 KB: the real full list, seven packs and a tick for every task come to about
// 155 KB once encrypted; 64 KB stopped syncing after about three quarters of the ticks.
export const SHARE_MAX_BYTES = 256 * 1024;
export const SHARE_DAILY_REQUESTS = 10000;
export const SHARE_DAILY_WRITES = 4000; // 3,000 creates + 1,000 updates; target-day test before enabling.
export const SHARE_IP_LIMIT = { max: 120, windowS: 60 };
/** Purchase checks per connection: a couple needs one a day; RevenueCat allows the whole app 480 a minute. */
export const SHARE_PROOF_LIMIT = { max: 20, windowS: 3600 };
/** A share ends this long after the last day the server confirmed the purchase. */
export const SHARE_LIFE_MS = 90 * 86400000;
const ID = /^[a-f0-9]{64}$/;
const missing = () => reply(404, { error: 'Shared plan unavailable.' });
const reply = (status: number, body: object) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
const limited = () => reply(429, { error: 'Sharing is busy. Please try again later.' });
const unchecked = () => reply(503, { error: "Can't check your purchase right now. Try again soon.", code: 'purchase_unchecked' });
const notBought = () => reply(403, { error: 'Sharing comes with the full plan. Restore your purchase and try again.', code: 'not_bought' });
const alreadyShared = () => reply(409, { error: 'This purchase is already sharing a plan. End the old share and invite again.', code: 'already_shared' });
const refunded = () => reply(410, { error: 'This purchase was refunded, so sharing has ended.', code: 'refunded' });
type ShareDB = LimitDB & { batch(statements: unknown[]): Promise<{ meta?: { changes?: number } }[]> };
type Changes = { meta?: { changes?: number } };

async function proven(req: Request, env: ShareEnv, db: LimitDB, upstream: typeof fetch, now: number): Promise<Proof | Response> {
  const id = buyerId(req);
  if (!id) return notBought();
  if (!(await takeSlot(db, 'app-share-proof', await callerKey(req.headers), SHARE_PROOF_LIMIT, Math.floor(now / 1000)))) return limited();
  return (await shareProof(id, env, upstream, now)) ?? unchecked();
}

/** Opens a share for a purchase the server confirmed. One live share per purchase, decided inside one transaction. */
async function create(req: Request, env: ShareEnv, db: ShareDB, body: { ciphertext: string; event?: unknown; replace?: unknown }, upstream: typeof fetch, now: number) {
  const proof = await proven(req, env, db, upstream, now);
  if (proof instanceof Response) return proof;
  const key = body.event === undefined ? proof.full[0] : proof.events.get(String(body.event));
  if (!key) return proof.incomplete ? unchecked() : notBought();
  // Every purchase that pays for this same plan: a buyer with both the full plan and the planner has one plan.
  const same = body.event === undefined ? proof.full : [key];
  const replace = body.replace === true;
  if (!replace) for (const other of same.slice(1)) {
    if (await db.prepare('SELECT 1 AS x FROM app_share_owners o JOIN app_plan_shares s ON s.id = o.share_id WHERE o.purchase_hash = ? AND s.expires_at > ?').bind(other, now).first()) return alreadyShared();
  }
  const random = crypto.getRandomValues(new Uint8Array(32));
  const created = Array.from(random, b => b.toString(16).padStart(2, '0')).join('');
  const results = await db.batch([
    // "End the old share and invite again": the lost link stops working in the same transaction.
    ...(replace ? same.flatMap(hash => [
      db.prepare('DELETE FROM app_plan_shares WHERE id IN (SELECT share_id FROM app_share_owners WHERE purchase_hash = ?)').bind(hash),
      db.prepare('DELETE FROM app_share_owners WHERE purchase_hash = ?').bind(hash),
    ]) : []),
    db.prepare(`INSERT INTO app_share_owners(purchase_hash, share_id) VALUES (?1, ?2)
      ON CONFLICT(purchase_hash) DO UPDATE SET share_id = excluded.share_id
      WHERE NOT EXISTS (SELECT 1 FROM app_plan_shares s WHERE s.id = app_share_owners.share_id AND s.expires_at > ?3)`).bind(key, created, now),
    db.prepare(`INSERT INTO app_plan_shares(id, ciphertext, revision, expires_at)
      SELECT ?1, ?2, 1, ?3 WHERE EXISTS (SELECT 1 FROM app_share_owners WHERE purchase_hash = ?4 AND share_id = ?1)`).bind(created, body.ciphertext, now + SHARE_LIFE_MS, key),
  ]);
  return results[results.length - 1]?.meta?.changes === 1 ? reply(201, { id: created, revision: 1 }) : alreadyShared();
}

const end = (db: ShareDB, id: string) => db.batch([
  db.prepare('DELETE FROM app_plan_shares WHERE id = ?').bind(id),
  db.prepare('DELETE FROM app_share_owners WHERE share_id = ?').bind(id),
]);

/** The owner phone's daily check. Only a confirmed purchase pushes the end date out and only a clear
 * "refunded" ends the share; anything unsure leaves it exactly as it was. */
async function renew(req: Request, env: ShareEnv, db: ShareDB, id: string, upstream: typeof fetch, now: number) {
  const row = await db.prepare('SELECT o.purchase_hash AS purchase FROM app_plan_shares s LEFT JOIN app_share_owners o ON o.share_id = s.id WHERE s.id = ? AND s.expires_at > ?').bind(id, now).first();
  if (!row) return missing();
  const proof = await proven(req, env, db, upstream, now);
  if (proof instanceof Response) return proof;
  const held = String(row.purchase ?? '');
  if (!proof.full.includes(held) && ![...proof.events.values()].includes(held)) {
    const kind = proof.refunded.get(held);
    if (!kind || (kind === 'full' && proof.incomplete)) return proof.incomplete ? unchecked() : notBought();
    // They still own another purchase of the same plan: the share moves to it instead of ending.
    const other = kind === 'full' ? proof.full[0] : undefined;
    if (!other) { await end(db, id); return refunded(); }
    const [, moved] = await db.batch([
      db.prepare('DELETE FROM app_share_owners WHERE purchase_hash = ? AND share_id NOT IN (SELECT id FROM app_plan_shares WHERE expires_at > ?)').bind(other, now),
      db.prepare('UPDATE OR IGNORE app_share_owners SET purchase_hash = ? WHERE share_id = ?').bind(other, id),
    ]);
    // The other purchase already holds a live share: one per purchase, so this one ends.
    if (moved?.meta?.changes !== 1) { await end(db, id); return refunded(); }
  }
  const expiresAt = now + SHARE_LIFE_MS;
  const renewed = await db.prepare('UPDATE app_plan_shares SET expires_at = ? WHERE id = ?').bind(expiresAt, id).run() as Changes;
  return renewed.meta?.changes === 1 ? reply(200, { expiresAt }) : missing();
}

// The encryption key stays in the phone's link fragment. This service cannot inspect or attest to the
// ciphertext, so who paid comes only from the server's own purchase check (lib/share-proof.ts).
export async function planShare(req: Request, env: ShareEnv, upstream: typeof fetch = fetch, now = Date.now()): Promise<Response> {
  const db = env.DB as ShareDB | undefined;
  if (env.APP_SHARING_ENABLED !== 'true' || !db) return reply(503, { error: 'Sharing is not available yet.' });
  const write = req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE';
  if (!write && req.method !== 'GET') return reply(405, { error: 'Method unavailable.' });
  if (Number(req.headers.get('content-length')) > SHARE_MAX_BYTES) return reply(413, { error: 'Shared plan is too large.' });
  try {
    if (!(await takeSlot(db, 'app-share', await callerKey(req.headers), SHARE_IP_LIMIT, Math.floor(now / 1000)))) return limited();
    const day = new Date(now).toISOString().slice(0, 10);
    const capacity = await db.prepare(`INSERT INTO app_share_capacity(day, requests, writes) VALUES (?1, 1, ?2)
      ON CONFLICT(day) DO UPDATE SET requests = requests + 1, writes = writes + ?2
      WHERE requests < ?3 AND writes + ?2 <= ?4`).bind(day, write ? 1 : 0, SHARE_DAILY_REQUESTS, SHARE_DAILY_WRITES).run() as { meta?: { changes?: number } };
    if (capacity.meta?.changes !== 1) return limited();
    const id = new URL(req.url).searchParams.get('id') ?? '';
    if (req.method !== 'POST' && !ID.test(id)) return missing();
    if (req.method === 'GET') {
      const row = await db.prepare('SELECT ciphertext, revision FROM app_plan_shares WHERE id = ? AND expires_at > ?').bind(id, now).first();
      return row ? reply(200, row) : missing();
    }
    // The random id is the transport capability; the separate encryption key is
    // never sent here. Stopping sharing deletes the capability on the server.
    if (req.method === 'DELETE') {
      await end(db, id);
      return reply(200, { ok: true });
    }
    if (req.method === 'PATCH') return await renew(req, env, db, id, upstream, now);
    const reader = req.body?.getReader();
    if (!reader) return reply(400, { error: 'Invalid shared plan.' });
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > SHARE_MAX_BYTES) { await reader.cancel(); return reply(413, { error: 'Shared plan is too large.' }); }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    let body: { ciphertext?: unknown; revision?: unknown; event?: unknown; replace?: unknown };
    try { body = JSON.parse(new TextDecoder().decode(bytes)); }
    catch { return reply(400, { error: 'Invalid shared plan.' }); }
    if (!body || typeof body.ciphertext !== 'string' || body.ciphertext.length < 40 || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.ciphertext)) return reply(400, { error: 'Invalid shared plan.' });
    if (req.method === 'POST') return await create(req, env, db, { ciphertext: body.ciphertext, event: body.event, replace: body.replace }, upstream, now);
    if (!Number.isSafeInteger(body.revision) || Number(body.revision) < 1) return reply(400, { error: 'Invalid revision.' });
    const result = await db.prepare('UPDATE app_plan_shares SET ciphertext = ?, revision = revision + 1 WHERE id = ? AND revision = ? AND expires_at > ?')
      .bind(body.ciphertext, id, body.revision, now).run() as { meta?: { changes?: number } };
    if (result.meta?.changes === 1) return reply(200, { revision: Number(body.revision) + 1 });
    const exists = await db.prepare('SELECT revision FROM app_plan_shares WHERE id = ? AND expires_at > ?').bind(id, now).first();
    return exists ? reply(409, { error: 'Read the latest plan and merge before trying again.' }) : missing();
  } catch {
    // Missing migration or storage failure fails closed, without echoing private payloads.
    return reply(503, { error: 'Sharing is temporarily unavailable.' });
  }
}

/** Hourly retention sweep, independent of traffic or whether sharing is enabled. */
export async function purgeExpiredShares(db: LimitDB, now = Date.now()) {
  const result = await db.prepare('DELETE FROM app_plan_shares WHERE expires_at <= ?').bind(now).run() as { meta?: { changes?: number } };
  await db.prepare('DELETE FROM app_share_capacity WHERE day < ?').bind(new Date(now - 86400000).toISOString().slice(0, 10)).run();
  // Before migration 0019 there is no owner table: nothing to tidy, and the sweep above has already run.
  if (await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'app_share_owners'").bind().first()) {
    await db.prepare('DELETE FROM app_share_owners WHERE share_id NOT IN (SELECT id FROM app_plan_shares)').run();
  }
  return { deleted: result.meta?.changes ?? 0 };
}
