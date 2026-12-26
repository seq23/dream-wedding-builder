import { callerKey, sha256, takeSlot, type LimitDB } from './abuse-limits';
import { buyerId } from './app-unlock';
import { shareProof, type Proof, type ShareEnv } from './share-proof';

// 256 KB: the real full list, seven packs and a tick for every task come to about
// 155 KB once encrypted; 64 KB stopped syncing after about three quarters of the ticks.
export const SHARE_MAX_BYTES = 256 * 1024;
export const SHARE_DAILY_REQUESTS = 10000;
export const SHARE_DAILY_WRITES = 4000; // 3,000 creates + 1,000 updates; target-day test before enabling.
export const SHARE_IP_LIMIT = { max: 120, windowS: 60 };
/** A day's requests from one connection, and on one share (two phones at about 40 a day use a seventh). */
export const SHARE_IP_DAY_LIMIT = { max: 600, windowS: 86400 };
export const SHARE_DAY_LIMIT = 300;
/** Stop is exempt from every cap above; it keeps only this one, per connection. */
export const SHARE_STOP_LIMIT = { max: 30, windowS: 3600 };
/** An invite link can be joined for this long after it was made. */
export const SHARE_INVITE_MS = 7 * 86400000;
/** Purchase checks per connection: a couple needs one a day; RevenueCat allows the whole app 480 a minute. */
export const SHARE_PROOF_LIMIT = { max: 20, windowS: 3600 };
/** A share ends this long after the last day the server confirmed the purchase. */
export const SHARE_LIFE_MS = 90 * 86400000;
const ID = /^[a-f0-9]{64}$/; // share ids and the two phones' secrets: 256 random bits
const missing = () => reply(404, { error: 'Shared plan unavailable.' });
const reply = (status: number, body: object) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
const limited = () => reply(429, { error: 'Sharing is busy. Please try again later.' });
const unchecked = () => reply(503, { error: "Can't check your purchase right now. Try again soon.", code: 'purchase_unchecked' });
const notBought = () => reply(403, { error: 'Sharing comes with the full plan. Restore your purchase and try again.', code: 'not_bought' });
const alreadyShared = () => reply(409, { error: 'This purchase is already sharing a plan. End the old share and invite again.', code: 'already_shared' });
const refunded = () => reply(410, { error: 'This purchase was refunded, so sharing has ended.', code: 'refunded' });
const linkUsed = () => reply(409, { error: 'This link has already been used. Ask for a new one.', code: 'link_used' });
const tooOld = () => reply(410, { error: 'This link is too old. Ask for a new one.', code: 'invite_expired' });
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
type ShareDB = LimitDB & { batch(statements: unknown[]): Promise<{ meta?: { changes?: number } }[]> };
type Changes = { meta?: { changes?: number } };
type Share = { revision: number; expires_at: number; created_at: number | null; joined_at: number | null; owner_hash: string | null; partner_hash: string | null; left_at: number | null };

const held = async (db: ShareDB, id: string) =>
  await db.prepare(`SELECT s.revision, s.expires_at, k.created_at, k.joined_at, k.owner_hash, k.partner_hash, k.left_at
    FROM app_plan_shares s LEFT JOIN app_share_secrets k ON k.share_id = s.id WHERE s.id = ?`).bind(id).first() as Share | null;

/** Whose secret this is; null for a missing, wrong or left partner's secret. */
async function role(req: Request, row: Share): Promise<'owner' | 'partner' | 'left' | null> {
  const secret = req.headers.get('x-share-secret') ?? '';
  if (!ID.test(secret)) return null;
  const hash = await sha256(secret);
  if (hash === row.owner_hash) return 'owner';
  if (hash === row.partner_hash) return row.left_at === null ? 'partner' : 'left';
  return null;
}

/** Counts one request against the share's day and then everyone's; false = one of them is used up.
 * Only a caller who has proved something (a secret, a live invite, a purchase) gets this far. */
async function spend(db: ShareDB, id: string | null, write: boolean, now: number): Promise<boolean> {
  const day = new Date(now).toISOString().slice(0, 10);
  if (id) {
    const own = await db.prepare(`UPDATE app_share_secrets SET used = CASE WHEN used_day = ?1 THEN used + 1 ELSE 1 END, used_day = ?1
      WHERE share_id = ?2 AND (used_day IS NOT ?1 OR used < ?3)`).bind(day, id, SHARE_DAY_LIMIT).run() as Changes;
    if (own.meta?.changes !== 1) return false;
  }
  const all = await db.prepare(`INSERT INTO app_share_capacity(day, requests, writes) VALUES (?1, 1, ?2)
    ON CONFLICT(day) DO UPDATE SET requests = requests + 1, writes = writes + ?2
    WHERE requests < ?3 AND writes + ?2 <= ?4`).bind(day, write ? 1 : 0, SHARE_DAILY_REQUESTS, SHARE_DAILY_WRITES).run() as Changes;
  return all.meta?.changes === 1;
}

async function proven(req: Request, env: ShareEnv, db: LimitDB, upstream: typeof fetch, now: number): Promise<Proof | Response> {
  const id = buyerId(req);
  if (!id) return notBought();
  if (!(await takeSlot(db, 'app-share-proof', await callerKey(req.headers), SHARE_PROOF_LIMIT, Math.floor(now / 1000)))) return limited();
  const proof = await shareProof(id, env, upstream, now);
  if (!proof) return unchecked();
  // The signing secret was replaced: what this buyer just proved is theirs moves to the new hash, so the share stays theirs.
  for (const [old, current] of proof.renamed) await db.prepare('UPDATE OR IGNORE app_share_owners SET purchase_hash = ?1 WHERE purchase_hash = ?2').bind(current, old).run();
  return proof;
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
  if (!(await spend(db, null, true, now))) return limited();
  const created = random();
  const secret = random();
  const ownerHash = await sha256(secret);
  const results = await db.batch([
    // "End the old share and invite again": the lost link stops working in the same transaction.
    ...(replace ? same.flatMap(hash => [
      db.prepare('DELETE FROM app_share_secrets WHERE share_id IN (SELECT share_id FROM app_share_owners WHERE purchase_hash = ?)').bind(hash),
      db.prepare('DELETE FROM app_plan_shares WHERE id IN (SELECT share_id FROM app_share_owners WHERE purchase_hash = ?)').bind(hash),
      db.prepare('DELETE FROM app_share_owners WHERE purchase_hash = ?').bind(hash),
    ]) : []),
    db.prepare(`INSERT INTO app_share_owners(purchase_hash, share_id) VALUES (?1, ?2)
      ON CONFLICT(purchase_hash) DO UPDATE SET share_id = excluded.share_id
      WHERE NOT EXISTS (SELECT 1 FROM app_plan_shares s WHERE s.id = app_share_owners.share_id AND s.expires_at > ?3)`).bind(key, created, now),
    db.prepare(`INSERT INTO app_plan_shares(id, ciphertext, revision, expires_at)
      SELECT ?1, ?2, 1, ?3 WHERE EXISTS (SELECT 1 FROM app_share_owners WHERE purchase_hash = ?4 AND share_id = ?1)`).bind(created, body.ciphertext, now + SHARE_LIFE_MS, key),
    // Who may touch it sits beside the share (migration 0020); written only when the share was.
    db.prepare(`INSERT INTO app_share_secrets(share_id, owner_hash, created_at)
      SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM app_plan_shares WHERE id = ?1)`).bind(created, ownerHash, now),
  ]);
  return results[results.length - 1]?.meta?.changes === 1 ? reply(201, { id: created, revision: 1, secret }) : alreadyShared();
}

const end = (db: ShareDB, id: string) => db.batch([
  db.prepare('DELETE FROM app_plan_shares WHERE id = ?').bind(id),
  db.prepare('DELETE FROM app_share_secrets WHERE share_id = ?').bind(id),
  db.prepare('DELETE FROM app_share_owners WHERE share_id = ?').bind(id),
]);

/** The owner phone's daily check. Only a confirmed purchase pushes the end date out and only a clear
 * "refunded" ends the share; anything unsure leaves it exactly as it was. */
async function renew(req: Request, env: ShareEnv, db: ShareDB, id: string, upstream: typeof fetch, now: number) {
  const row = await db.prepare('SELECT o.purchase_hash AS purchase FROM app_plan_shares s LEFT JOIN app_share_owners o ON o.share_id = s.id WHERE s.id = ? AND s.expires_at > ?').bind(id, now).first();
  if (!row) return missing();
  const proof = await proven(req, env, db, upstream, now);
  if (proof instanceof Response) return proof;
  const stored = String(row.purchase ?? '');
  const held = proof.renamed.get(stored) ?? stored;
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

/** The one partner place. The link is used up by the first phone to press Join, whatever happens next. */
async function join(db: ShareDB, id: string, row: Share, now: number) {
  if (row.partner_hash) return linkUsed();
  if (!(Number(row.created_at) + SHARE_INVITE_MS > now)) return tooOld();
  if (!(await spend(db, id, true, now))) return limited();
  const secret = random();
  const taken = await db.prepare(`UPDATE app_share_secrets SET partner_hash = ?1, joined_at = ?2 WHERE share_id = ?3 AND partner_hash IS NULL
    AND EXISTS (SELECT 1 FROM app_plan_shares WHERE id = ?3 AND expires_at > ?2)`)
    .bind(await sha256(secret), now, id).run() as Changes;
  return taken.meta?.changes === 1 ? reply(201, { secret, revision: row.revision }) : linkUsed();
}

/** Stop (the owner: the server copy is deleted) or Leave (the partner: their access ends). Never capped by the
 * day's allowances, and safe to send again until the phone hears the answer. */
async function stop(req: Request, db: ShareDB, id: string, now: number) {
  // No secret: the same answer whether or not a share is there.
  if (!ID.test(id) || !ID.test(req.headers.get('x-share-secret') ?? '')) return missing();
  const row = await held(db, id);
  if (!row) return reply(200, { ok: true }); // nothing is stored under this id
  const who = await role(req, row);
  if (who === 'owner') { await end(db, id); return reply(200, { ok: true }); }
  if (!who) return reply(200, { ok: true }); // not yours: nothing changes, and the answer is the one above
  if (who === 'partner') await db.prepare('UPDATE app_share_secrets SET left_at = ? WHERE share_id = ?').bind(now, id).run();
  return reply(200, { ok: true, left: true });
}

/** The request body of a create or an update, never read past the size cap. */
async function readBody(req: Request): Promise<Response | { ciphertext: string; revision?: unknown; event?: unknown; replace?: unknown }> {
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
  return { ...body, ciphertext: body.ciphertext };
}

// The encryption key stays in the phone's link fragment. This service cannot inspect or attest to the
// ciphertext, so who paid comes only from the server's own purchase check (lib/share-proof.ts), and who
// may read, change or delete a share only from the secret the server gave that phone (x-share-secret).
export async function planShare(req: Request, env: ShareEnv, upstream: typeof fetch = fetch, now = Date.now()): Promise<Response> {
  const db = env.DB as ShareDB | undefined;
  if (env.APP_SHARING_ENABLED !== 'true' || !db) return reply(503, { error: 'Sharing is not available yet.' });
  if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return reply(405, { error: 'Method unavailable.' });
  if (Number(req.headers.get('content-length')) > SHARE_MAX_BYTES) return reply(413, { error: 'Shared plan is too large.' });
  try {
    const url = new URL(req.url);
    const id = url.searchParams.get('id');
    const caller = await callerKey(req.headers);
    const seconds = Math.floor(now / 1000);
    if (req.method === 'DELETE') {
      if (!(await takeSlot(db, 'app-share-stop', caller, SHARE_STOP_LIMIT, seconds))) return limited();
      return await stop(req, db, id ?? '', now);
    }
    if (!(await takeSlot(db, 'app-share', caller, SHARE_IP_LIMIT, seconds)) || !(await takeSlot(db, 'app-share-day', caller, SHARE_IP_DAY_LIMIT, seconds))) return limited();
    if (req.method === 'POST' && id === null) {
      const body = await readBody(req);
      return body instanceof Response ? body : await create(req, env, db, body, upstream, now);
    }
    // A made-up or ended id, or a wrong secret, is refused here: it spends nobody's daily allowance.
    if (!id || !ID.test(id)) return missing();
    const row = await held(db, id);
    if (!row || !(row.expires_at > now)) return missing();
    if (req.method === 'POST') return await join(db, id, row, now);
    const who = await role(req, row);
    if (who !== 'owner' && who !== 'partner') return missing();
    if (req.method === 'PATCH') {
      if (who !== 'owner') return missing();
      return (await spend(db, id, true, now)) ? await renew(req, env, db, id, upstream, now) : limited();
    }
    if (req.method === 'GET') {
      if (!(await spend(db, id, false, now))) return limited();
      const headers = {
        'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'x-share-expires': String(row.expires_at),
        'x-share-partner': row.partner_hash === null ? 'waiting' : row.left_at === null ? 'joined' : 'left',
        // When the other phone joined, so the owner can see it and stop sharing if it was not her partner.
        ...(row.joined_at ? { 'x-share-joined': String(row.joined_at) } : {}),
      };
      // The phone says which revision it holds; if nothing changed there is no body to send.
      if (Number(url.searchParams.get('revision')) === row.revision) return new Response(null, { status: 204, headers });
      const plan = await db.prepare('SELECT ciphertext, revision FROM app_plan_shares WHERE id = ?').bind(id).first();
      return plan ? Response.json(plan, { headers }) : missing();
    }
    const body = await readBody(req);
    if (body instanceof Response) return body;
    if (!Number.isSafeInteger(body.revision) || Number(body.revision) < 1) return reply(400, { error: 'Invalid revision.' });
    if (!(await spend(db, id, true, now))) return limited();
    const result = await db.prepare('UPDATE app_plan_shares SET ciphertext = ?, revision = revision + 1 WHERE id = ? AND revision = ? AND expires_at > ?')
      .bind(body.ciphertext, id, body.revision, now).run() as Changes;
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
  const table = (name: string) => db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").bind(name).first();
  // The scrambled connection keys of the share limits are not kept past their longest window (one day).
  if (await table('rate_events')) await db.prepare("DELETE FROM rate_events WHERE bucket LIKE 'app-share%' AND at <= ?").bind(Math.floor(now / 1000) - SHARE_IP_DAY_LIMIT.windowS).run();
  // Before migration 0019 there is no owner table: nothing to tidy, and the sweep above has already run.
  if (await table('app_share_owners')) {
    await db.prepare('DELETE FROM app_share_owners WHERE share_id NOT IN (SELECT id FROM app_plan_shares)').run();
  }
  if (await table('app_share_secrets')) {
    await db.prepare('DELETE FROM app_share_secrets WHERE share_id NOT IN (SELECT id FROM app_plan_shares)').run();
  }
  return { deleted: result.meta?.changes ?? 0 };
}
