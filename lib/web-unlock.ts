// Web purchase -> full plan in the app (Phase 8). Switched off unless WEB_TO_APP_UNLOCK_ENABLED is 'true'.
//
// A web buyer of the Wedding Checklist PDF or the Operations Suite (FULL_PLAN_PRODUCT_IDS) sees one app code on her
// order page and on her dated-plan page (both already hold the signed link from her order email). She types it on the
// app's "Have a full plan code?" screen. The app sends only the code and RevenueCat's anonymous purchase ID; this
// file checks the code, asks RevenueCat to grant this phone the full_plan entitlement, and from then on the content door
// (lib/app-unlock.ts) delivers the full plan exactly as for an in-app buyer, but only while ALL of these hold: a live
// web_unlock_device row, the web purchase still ACTIVE in our entitlements table (a refund closes the door), and
// RevenueCat still showing the dated (granted, not purchased) full_plan entitlement.
//
// Store rules (docs/WEB_TO_APP_UNLOCK.md): the app sells the same full plan as an in-app purchase and never links to,
// names a price for, or points at buying on the web. The unlock screen only accepts a code. Apple 3.1.3(b) and Google
// Play's payments policy allow that; the owner reviews both before switching it on.
//
// Order of checks: switch -> body and ID format -> try limits (atomic, BEFORE the lookup) -> code format -> code known
// and its purchase ACTIVE and a full-plan product -> ID known to RevenueCat -> does it already hold a full_plan -> device slot (cap WEB_UNLOCK_MAX_DEVICES
// per purchase, reserved with expires_at 0, which opens no door) -> the grant -> the row is made live. Any RevenueCat
// failure that may have granted revokes the GRANTED full_plan (never a purchase, and never when the phone already held
// one), gives the slot back and answers 503: never half-done.
// Stored: HMACs of the code, the anonymous ID and the IP (WEB_UNLOCK_SECRET), the entitlement id, timestamps.
import { takeSlot, type LimitDB } from './abuse-limits';
import { FULL_PLAN_PRODUCT_IDS } from './full-plan';
import { REVENUECAT_PROJECT } from './revenuecat-project';
import { ENTITLEMENT_IDS } from './review-unlock';

export const WEB_UNLOCK_LIMITS = {
  burst: { max: 5, windowS: 60 }, perIp: { max: 20, windowS: 86400 }, global: { max: 2000, windowS: 86400 },
  maxDevices: 3, grantDays: 1825,
} as const;
/** No I, L, O, 0 or 1: a code read off a laptop screen and typed on a phone. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE = new RegExp(`^[${CODE_ALPHABET}]{10}$`);
const ANON_ID = /^\$RCAnonymousID:[0-9a-f]{32}$/;
const DAY = 86_400_000, MAX_BODY = 1024;
const RC = `https://api.revenuecat.com/v2/projects/${REVENUECAT_PROJECT}/customers`;

export interface WebUnlockEnv {
  WEB_TO_APP_UNLOCK_ENABLED?: string; WEB_UNLOCK_SECRET?: string; WEB_UNLOCK_MAX_DEVICES?: string; WEB_UNLOCK_GRANT_DAYS?: string;
  REVENUECAT_SECRET?: string; APP_PURCHASES_ENABLED?: string; DB?: LimitDB;
}

export const WEB_UNLOCK_DDL = [
  `CREATE TABLE IF NOT EXISTS web_unlock_code (code_hash TEXT PRIMARY KEY, entitlement_id TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS web_unlock_device (entitlement_id TEXT NOT NULL, id_hash TEXT NOT NULL, granted_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY (entitlement_id, id_hash))`,
  `CREATE INDEX IF NOT EXISTS web_unlock_device_id ON web_unlock_device (id_hash)`,
];

const json = (body: object, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' } });
const closed = () => json({ error: 'NOT_FOUND' }, 404);
const stop = (code: string) => console.error(JSON.stringify({ event: 'NAMED_STOP', stop: code, where: 'web-unlock' }));

/** Open only with the switch at exactly 'true' and every secret and binding present. Anything else reads as closed. */
export function webUnlockOpen(env: WebUnlockEnv): boolean {
  return env.WEB_TO_APP_UNLOCK_ENABLED === 'true' && (env.WEB_UNLOCK_SECRET ?? '').length >= 32 &&
    !!env.REVENUECAT_SECRET && env.APP_PURCHASES_ENABLED === 'true' && !!env.DB;
}
const bounded = (raw: string | undefined, fallback: number, max: number) => { const n = Number(raw ?? fallback); return Number.isInteger(n) && n > 0 && n <= max ? n : fallback; };
const maxDevices = (env: WebUnlockEnv) => bounded(env.WEB_UNLOCK_MAX_DEVICES, WEB_UNLOCK_LIMITS.maxDevices, 10);
const grantDays = (env: WebUnlockEnv) => bounded(env.WEB_UNLOCK_GRANT_DAYS, WEB_UNLOCK_LIMITS.grantDays, 3650);

async function hmac(secret: string, text: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}
const hex = (bytes: Uint8Array) => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');

/** Upper-case, spaces and dashes dropped: "abcde-fghjk" and "ABCDE FGHJK" are the same code. */
export const normalizeCode = (typed: string) => typed.toUpperCase().replace(/[\s-]/g, '');
/** The code shown to a person: two groups of five. */
export const showCode = (code: string) => `${code.slice(0, 5)}-${code.slice(5)}`;
/** One fixed code per web purchase, so the order page and the plan page always show the same one. */
export async function codeFor(secret: string, entitlementId: string): Promise<string> {
  const bytes = await hmac(secret, `code:${entitlementId}`);
  return [...bytes.slice(0, 10)].map(b => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}
const codeHash = async (secret: string, code: string) => hex(await hmac(secret, `codehash:${code}`));
export const webIdHash = async (secret: string, id: string) => hex(await hmac(secret, `id:${id}`));

type EntRow = { id?: string; product_id?: string; status?: string } | null;
const fullPlanPurchase = (row: EntRow) => !!row?.id && row.status === 'ACTIVE' && FULL_PLAN_PRODUCT_IDS.includes(String(row.product_id));

/** The app code for one ACTIVE full-plan web purchase, or null (switch off, other product, refunded). Saves only the
 * code's HMAC so a typed code can be looked up later; after a WEB_UNLOCK_SECRET change the stored HMAC is replaced, so
 * the code the pages now show is the one that works (old codes stop working). */
export async function issueAppCode(env: WebUnlockEnv, entitlementId: string, now = Date.now()): Promise<string | null> {
  if (!webUnlockOpen(env) || !entitlementId) return null;
  const db = env.DB!, secret = env.WEB_UNLOCK_SECRET!;
  const ent = await db.prepare('SELECT id, product_id, status FROM entitlements WHERE id = ?').bind(entitlementId).first() as EntRow;
  if (!fullPlanPurchase(ent)) return null;
  const code = await codeFor(secret, entitlementId);
  await db.prepare('INSERT INTO web_unlock_code (code_hash, entitlement_id, created_at) VALUES (?, ?, ?) ON CONFLICT(entitlement_id) DO UPDATE SET code_hash = excluded.code_hash WHERE code_hash <> excluded.code_hash')
    .bind(await codeHash(secret, code), entitlementId, now).run();
  return code;
}

/** GET /api/web-unlock: 200 only while the door is switched on and fully set up, so the app shows its code link only then. */
export function webUnlockStatus(env: WebUnlockEnv): Response {
  return webUnlockOpen(env) ? json({ open: true }) : closed();
}

/** POST /api/web-unlock {code, app_user_id}. */
export async function webUnlock(request: Request, env: WebUnlockEnv, fetcher: typeof fetch = fetch, now = Date.now()): Promise<Response> {
  if (!webUnlockOpen(env)) return closed();
  const length = Number(request.headers.get('content-length') ?? 0);
  if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '') || length > MAX_BODY) return json({ error: 'BAD_REQUEST' }, 400);
  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ error: 'BAD_REQUEST' }, 400);
  let body: Record<string, unknown> | null;
  try { body = JSON.parse(raw); } catch { return json({ error: 'BAD_REQUEST' }, 400); }
  const typed = body?.code, id = body?.app_user_id;
  if (typeof typed !== 'string' || typed.length > 32 || typeof id !== 'string' || !ANON_ID.test(id)) return json({ error: 'BAD_REQUEST' }, 400);

  const db = env.DB!, secret = env.WEB_UNLOCK_SECRET!;
  const ipHash = hex(await hmac(secret, `ip:${request.headers.get('cf-connecting-ip') ?? 'unknown'}`));
  const s = Math.floor(now / 1000);
  try {
    if (!await takeSlot(db, 'webunlock-burst', ipHash, WEB_UNLOCK_LIMITS.burst, s)) return json({ error: 'SLOW_DOWN' }, 429);
    if (!await takeSlot(db, 'webunlock-ip', ipHash, WEB_UNLOCK_LIMITS.perIp, s)) { stop('WEB_UNLOCK_IP_DAILY_CAP'); return json({ error: 'SLOW_DOWN' }, 429); }
    if (!await takeSlot(db, 'webunlock-all', 'all', WEB_UNLOCK_LIMITS.global, s)) { stop('WEB_UNLOCK_DAILY_CAP'); return json({ error: 'SLOW_DOWN' }, 429); }
  } catch { stop('WEB_UNLOCK_DB_UNAVAILABLE'); return json({ error: 'TRY_AGAIN' }, 503); }

  const code = normalizeCode(typed);
  if (!CODE.test(code)) return json({ error: 'WRONG_CODE' }, 403);
  let entitlementId: string;
  try {
    const row = await db.prepare(`SELECT e.id, e.product_id, e.status FROM web_unlock_code c JOIN entitlements e ON e.id = c.entitlement_id WHERE c.code_hash = ?`)
      .bind(await codeHash(secret, code)).first() as EntRow;
    if (!row?.id) { stop('WEB_UNLOCK_CODE_WRONG'); return json({ error: 'WRONG_CODE' }, 403); }
    if (!fullPlanPurchase(row)) { stop('WEB_UNLOCK_PURCHASE_INACTIVE'); return json({ error: 'NOT_ACTIVE' }, 403); }
    entitlementId = row.id;
  } catch { stop('WEB_UNLOCK_DB_UNAVAILABLE'); return json({ error: 'TRY_AGAIN' }, 503); }

  const rc = (path: string, init: RequestInit = {}) => fetcher(`${RC}/${encodeURIComponent(id)}${path}`, {
    ...init, headers: { Authorization: `Bearer ${env.REVENUECAT_SECRET}`, 'content-type': 'application/json', Accept: 'application/json' },
    signal: AbortSignal.timeout(8000), redirect: 'manual',
  });
  try {
    const known = await rc('');
    if (known.status === 404) { stop('WEB_UNLOCK_ID_UNKNOWN'); return json({ error: 'TRY_AGAIN' }, 503); }
    if (!known.ok) throw Error(`HTTP_${known.status}`);
  } catch { stop('WEB_UNLOCK_RC_UNAVAILABLE'); return json({ error: 'TRY_AGAIN' }, 503); }

  // Does this phone already hold a dated full_plan (an earlier web grant, a Play review grant)? Then a failed grant
  // below must never revoke, because the revoke would take that one away too.
  let alreadyLive = true;
  try {
    const res = await rc('/active_entitlements?limit=20');
    if (!res.ok) throw Error(`HTTP_${res.status}`);
    const items = (await res.json() as { items?: unknown }).items;
    alreadyLive = (Array.isArray(items) ? items : []).some(v => {
      const item = (v ?? {}) as Record<string, unknown>;
      return item.entitlement_id === ENTITLEMENT_IDS.full_plan && (item.expires_at == null || (typeof item.expires_at === 'number' && item.expires_at > now));
    });
  } catch { stop('WEB_UNLOCK_RC_UNAVAILABLE'); return json({ error: 'TRY_AGAIN' }, 503); }

  const idHash = await webIdHash(secret, id);
  const expires = now + grantDays(env) * DAY;
  let newSlot = false;
  try {
    const had = await db.prepare('SELECT 1 AS x FROM web_unlock_device WHERE entitlement_id = ? AND id_hash = ?').bind(entitlementId, idHash).first();
    if (!had) {
      const row = await db.prepare('INSERT INTO web_unlock_device (entitlement_id, id_hash, granted_at, expires_at) SELECT ?, ?, ?, 0 WHERE (SELECT COUNT(*) FROM web_unlock_device WHERE entitlement_id = ?) < ? ON CONFLICT(entitlement_id, id_hash) DO NOTHING RETURNING id_hash')
        .bind(entitlementId, idHash, now, entitlementId, maxDevices(env)).first();
      if (row) newSlot = true;
      else if (!await db.prepare('SELECT 1 AS x FROM web_unlock_device WHERE entitlement_id = ? AND id_hash = ?').bind(entitlementId, idHash).first()) {
        stop('WEB_UNLOCK_DEVICE_CAP'); return json({ error: 'USED_UP' }, 403);
      }
    }
  } catch { stop('WEB_UNLOCK_DB_UNAVAILABLE'); return json({ error: 'TRY_AGAIN' }, 503); }

  let readonly = false, refused = false;
  try {
    const res = await rc('/actions/grant_entitlement', { method: 'POST', body: JSON.stringify({ entitlement_id: ENTITLEMENT_IDS.full_plan, expires_at: expires }) });
    if (res.status === 403) readonly = true;
    // A 4xx is a definite "not granted"; a timeout, a network error or a 5xx may still have granted.
    if (res.status >= 400 && res.status < 500) refused = true;
    if (!res.ok) throw Error(`HTTP_${res.status}`);
    await db.prepare('UPDATE web_unlock_device SET granted_at = ?, expires_at = ? WHERE entitlement_id = ? AND id_hash = ?').bind(now, expires, entitlementId, idHash).run();
  } catch {
    // Revoke the GRANTED entitlement (never a purchase) only when this call may have granted it and the phone held no
    // full_plan before, so a failure never takes away an earlier web or review grant. Then give the slot back.
    if (!refused && !alreadyLive) await rc('/actions/revoke_granted_entitlement', { method: 'POST', body: JSON.stringify({ entitlement_id: ENTITLEMENT_IDS.full_plan }) }).catch(() => {});
    if (newSlot) await db.prepare('DELETE FROM web_unlock_device WHERE entitlement_id = ? AND id_hash = ?').bind(entitlementId, idHash).run().catch(() => {});
    stop(readonly ? 'WEB_UNLOCK_RC_KEY_READONLY' : 'WEB_UNLOCK_RC_UNAVAILABLE');
    return json({ error: 'TRY_AGAIN' }, 503);
  }
  console.log(JSON.stringify({ event: 'WEB_UNLOCKED' }));
  return json({ unlocked: true });
}

/** POST /api/web-unlock/code {token}: the order page and the dated-plan page show the code from the signed link they
 * already hold. 404 while switched off (the pages then show nothing). */
export async function webUnlockCode(request: Request, env: WebUnlockEnv & { DOWNLOAD_SIGNING_SECRET?: string },
  verify: (token: string, secret: string, now: number) => { entitlementId: string } | null, now = Date.now()): Promise<Response> {
  if (!webUnlockOpen(env)) return closed();
  if (!env.DOWNLOAD_SIGNING_SECRET) { stop('WEB_UNLOCK_SIGNING_SECRET_MISSING'); return json({ error: 'TRY_AGAIN' }, 503); }
  let body: Record<string, unknown> | null = null;
  try { const raw = await request.text(); if (raw.length <= MAX_BODY) body = JSON.parse(raw); } catch { body = null; }
  const signed = typeof body?.token === 'string' ? verify(body.token, env.DOWNLOAD_SIGNING_SECRET, now) : null;
  if (!signed) return json({ error: 'EXPIRED' }, 401);
  try {
    const code = await issueAppCode(env, signed.entitlementId, now);
    return code ? json({ code: showCode(code), max_devices: maxDevices(env) }) : json({ error: 'NOT_INCLUDED' }, 403);
  } catch { stop('WEB_UNLOCK_DB_UNAVAILABLE'); return json({ error: 'TRY_AGAIN' }, 503); }
}

/** The web purchase behind this phone: 'active' only while the switch is on, a live device row exists for this ID,
 * its web purchase is still ACTIVE (refunds close it), and RevenueCat shows a dated full_plan.
 * 'unchecked' = couldn't check, which is never "did not buy". */
export type WebPurchase = { state: 'active'; purchase: string } | { state: 'none' | 'unchecked' };
export async function webPurchase(id: string, env: WebUnlockEnv, upstream: typeof fetch, now: number): Promise<WebPurchase> {
  if (!webUnlockOpen(env) || !ANON_ID.test(id)) return { state: 'none' };
  try {
    const idHash = await webIdHash(env.WEB_UNLOCK_SECRET!, id);
    const row = await env.DB!.prepare(`SELECT e.id AS purchase FROM web_unlock_device d JOIN entitlements e ON e.id = d.entitlement_id
      WHERE d.id_hash = ? AND d.expires_at > ? AND e.status = 'ACTIVE' LIMIT 1`).bind(idHash, now).first();
    if (!row) return { state: 'none' };
    const res = await upstream(`${RC}/${encodeURIComponent(id)}/active_entitlements?limit=20`, {
      headers: { Authorization: `Bearer ${env.REVENUECAT_SECRET}`, Accept: 'application/json' }, signal: AbortSignal.timeout(8000), redirect: 'manual',
    });
    if (!res.ok) throw Error(`HTTP_${res.status}`);
    const items = (await res.json() as { items?: unknown }).items;
    const live = (Array.isArray(items) ? items : []).some(v => {
      const item = (v ?? {}) as Record<string, unknown>;
      return item.entitlement_id === ENTITLEMENT_IDS.full_plan && typeof item.expires_at === 'number' && item.expires_at > now;
    });
    return live ? { state: 'active', purchase: String(row.purchase) } : { state: 'none' };
  } catch { stop('WEB_UNLOCK_DOOR_UNAVAILABLE'); return { state: 'unchecked' }; }
}

/** The web purchase this phone unlocked that has since been refunded, or null. Anything unsure is null. */
export async function refundedWebPurchase(id: string, env: WebUnlockEnv): Promise<string | null> {
  if (!env.DB || !env.WEB_UNLOCK_SECRET || !ANON_ID.test(id)) return null;
  try {
    const idHash = await webIdHash(env.WEB_UNLOCK_SECRET, id);
    const row = await env.DB.prepare(`SELECT e.id AS purchase FROM web_unlock_device d JOIN entitlements e ON e.id = d.entitlement_id
      WHERE d.id_hash = ? AND e.status = 'REVOKED' LIMIT 1`).bind(idHash).first();
    return row ? String(row.purchase) : null;
  } catch { return null; }
}

/** The door's side (lib/app-unlock.ts). Anything but 'active' is "none": real store purchases are decided elsewhere. */
export async function webEntitlements(id: string, env: WebUnlockEnv, upstream: typeof fetch, now: number): Promise<'full_plan'[]> {
  return (await webPurchase(id, env, upstream, now)).state === 'active' ? ['full_plan'] : [];
}

/** Hourly cron: device rows abandoned mid-grant (expires_at 0 for over a day) and try counters older than a day.
 * Before migration 0018 there is no table and nothing to purge, so it skips quietly instead of logging a stop. */
export async function purgeWebUnlockRows(db: LimitDB, now = Date.now()): Promise<{ skipped: boolean }> {
  const table = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'web_unlock_device'").bind().first();
  if (!table) return { skipped: true };
  await db.prepare('DELETE FROM web_unlock_device WHERE expires_at = 0 AND granted_at + ? < ?').bind(DAY, now).run();
  await db.prepare("DELETE FROM rate_events WHERE bucket LIKE 'webunlock-%' AND at <= ?").bind(Math.floor(now / 1000) - 86400).run();
  return { skipped: false };
}
