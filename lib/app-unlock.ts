import { callerKey, takeSlot, type LimitDB } from './abuse-limits';
import { createDownloadToken, verifyDownloadToken } from './fulfillment';
import { FULL_PLAN_KEY, TRADITION_PACKS, traditionPackKey } from './full-plan';
import { metricHash, metricsEnabled, recordAppUnlock } from './app-metrics';
import { REVENUECAT_PROJECT } from './revenuecat-project';
import { reviewEntitlements, reviewEventToken, type ReviewEnv } from './review-unlock';
import { webEntitlements, type WebUnlockEnv } from './web-unlock';

type Entitlement = 'full_plan' | 'printables' | 'day_of_kit';
const grants: Record<string, Entitlement[]> = {
  dw_full_plan: ['full_plan'], dw_planner_printables: ['full_plan', 'printables', 'day_of_kit'],
  dw_printables_topup: ['printables'], dw_day_of_kit: ['day_of_kit'],
  // dw_new_event is a consumable: it never grants a global entitlement (see confirmedNewEvents).
};
export const APP_ASSETS = [
  { id: 'full-plan', entitlement: 'full_plan', key: FULL_PLAN_KEY },
  ...TRADITION_PACKS.map(({ id }) => ({ id: `tradition-${id}`, entitlement: 'full_plan', key: traditionPackKey(id) })),
  { id: 'printables', entitlement: 'printables', key: 'app/printables-v2.zip', previousKey: 'app/printables-v1.zip' },
  { id: 'day-of-kit', entitlement: 'day_of_kit', key: 'app/day-of-kit-v4.zip', previousKey: 'app/day-of-kit-v3.zip' },
] as const;
export interface UnlockEnv extends Omit<ReviewEnv, 'DB'>, Omit<WebUnlockEnv, 'DB' | 'REVENUECAT_SECRET' | 'APP_PURCHASES_ENABLED'> {
  APP_PURCHASES_ENABLED?: string;
  /** 'true' only while Apple or Google review the app, or for her own test purchase:
   * store reviewers buy in the sandbox, and a refused sandbox purchase fails review. */
  APP_SANDBOX_PURCHASES?: string;
  APP_METRICS_ENABLED?: string;
  REVENUECAT_SECRET?: string;
  DOWNLOAD_SIGNING_SECRET?: string;
  DB?: LimitDB;
  PRODUCT_RELEASES?: { get(key: string): Promise<{ body: ReadableStream; size: number } | null> };
}
const reply = (status: number, body: object) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' } });
const refused = () => reply(403, { error: 'Purchase could not be confirmed. Restore your purchase and try again.' });
function stop(name: string) {
  console.error(JSON.stringify({ event: 'NAMED_STOP', stop: name, where: 'app-unlock' }));
  return reply(503, { error: 'Purchases are not available yet.', stop: name });
}
const record = (v: unknown): Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};

async function customerJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Missing verification response');
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 512 * 1024) { await reader.cancel(); throw new Error('Verification response too large'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder().decode(bytes));
}

export { REVENUECAT_PROJECT };
const RC = `https://api.revenuecat.com/v2/projects/${REVENUECAT_PROJECT}`;
/** One store purchase from GET /customers/{id}/purchases, with the store product ID resolved
 * through GET /products (a purchase names RevenueCat's internal product ID only). */
export interface StorePurchase { id: string; storeId: string; product: string; store: string; environment: string; status: string; purchasedAt: number }
export function storePurchases(purchases: unknown, products: unknown): StorePurchase[] {
  const storeIds = new Map<string, string>();
  for (const value of Array.isArray(record(products).items) ? record(products).items as unknown[] : []) {
    const p = record(value);
    if (typeof p.id === 'string' && typeof p.store_identifier === 'string') storeIds.set(p.id, p.store_identifier);
  }
  const list = record(purchases).items;
  return (Array.isArray(list) ? list.slice(0, 1000) : []).map(record).flatMap(p => {
    const product = typeof p.product_id === 'string' ? storeIds.get(p.product_id) : undefined;
    return product && typeof p.id === 'string' && p.id && typeof p.purchased_at === 'number' ? [{
      id: p.id, product, store: String(p.store),
      // The store's own transaction or order ID: it stays the same after a restore or a new phone.
      storeId: typeof p.store_purchase_identifier === 'string' && p.store_purchase_identifier ? p.store_purchase_identifier : p.id, environment: String(p.environment), status: String(p.status), purchasedAt: p.purchased_at,
    }] : [];
  });
}
/** A live, owned, one-time App Store or Google Play purchase. Promotional grants are not purchases,
 * and Test Store, refunded, future-dated and (unless the review switch is on) sandbox ones never count. */
const qualifies = (p: StorePurchase, now: number, allowSandbox: boolean) =>
  p.status === 'owned' && (p.store === 'app_store' || p.store === 'play_store') &&
  (p.environment === 'production' || (allowSandbox && p.environment === 'sandbox')) &&
  Number.isFinite(p.purchasedAt) && p.purchasedAt <= now;

/** Only entitlements backed by a real one-time store purchase qualify.
 * RevenueCat's server reply is the authority; client CustomerInfo is never accepted. */
export function confirmedEntitlements(purchases: StorePurchase[], now: number, allowSandbox = false): Entitlement[] {
  const owned = purchases.filter(p => Object.hasOwn(grants, p.product) && qualifies(p, now, allowSandbox));
  return (['full_plan', 'printables', 'day_of_kit'] as const).filter(name => owned.some(p => grants[p.product].includes(name)));
}

/** One opaque, stable token per verified `dw_new_event` store purchase. RevenueCat's
 * server reply is the per-buyer count; the token is a hash of the purchase, so a replayed,
 * repeated or restored purchase always yields the same token and the phone can bind it to
 * one event only. No request input is read. */
export async function confirmedNewEvents(purchases: StorePurchase[], now: number, allowSandbox = false): Promise<string[]> {
  const tokens = new Set<string>();
  for (const p of purchases) {
    if (p.product !== 'dw_new_event' || !qualifies(p, now, allowSandbox)) continue;
    tokens.add(await metricHash(JSON.stringify(['dw-new-event', p.store, p.id])));
  }
  return [...tokens];
}

/** 'unknown' = RevenueCat has no such customer. 'unreadable' = couldn't check (down, slow, refused
 * or a partial answer): never treat it as "did not buy". `listed` is false when an answer carried
 * no list at all, which sharing treats as couldn't check. */
export type PurchaseRead = { state: 'read'; purchases: StorePurchase[]; listed: boolean } | { state: 'unknown' } | { state: 'key_rejected' } | { state: 'unreadable' };

/** The one server read of a buyer's store purchases, used by unlocking and by sharing. */
export async function readPurchases(id: string, key: string, upstream: typeof fetch): Promise<PurchaseRead> {
  try {
    const get = (path: string) => upstream(`${RC}${path}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      // Workers refuse redirect 'error' (TypeError on every call); 'manual' leaves a 3xx
      // unfollowed and !ok, so it fails closed below.
      signal: AbortSignal.timeout(10000), redirect: 'manual',
    });
    const customer = encodeURIComponent(id);
    const [purchasesReply, productsReply] = await Promise.all([get(`/customers/${customer}/purchases?limit=1000`), get('/products?limit=1000')]);
    if ([purchasesReply, productsReply].some(r => r.status === 401 || r.status === 403)) return { state: 'key_rejected' };
    if (purchasesReply.status === 404) return { state: 'unknown' };
    if (!purchasesReply.ok || !productsReply.ok) return { state: 'unreadable' };
    const [purchasesJson, productsJson] = await Promise.all([customerJson(purchasesReply), customerJson(productsReply)]);
    if (record(purchasesJson).next_page || record(productsJson).next_page) return { state: 'unreadable' };
    const listed = [purchasesJson, productsJson].every(json => Array.isArray(record(json).items));
    return { state: 'read', purchases: storePurchases(purchasesJson, productsJson), listed };
  } catch { return { state: 'unreadable' }; }
}

/** Anonymous SDK IDs are random bearer capabilities. Never accept emails or custom
 * predictable IDs, put them in URLs, log them, or accept entitlement names from a phone. */
export const buyerId = (req: Request): string | undefined => req.headers.get('authorization')?.match(/^Bearer (\$RCAnonymousID:[a-f0-9]{32})$/)?.[1];

/** The buyer's file: the current one or, where a file replaced an older one, the older one while the
 * current one is missing, empty or unreadable. An empty object is never served. */
async function releaseFile(bucket: NonNullable<UnlockEnv['PRODUCT_RELEASES']>, key: string, previousKey?: string) {
  if (previousKey) {
    const current = await bucket.get(key).catch(() => null);
    if (current?.size) return current;
    console.error(JSON.stringify({ event: 'APP_PAID_ASSET_FALLBACK', key }));
  }
  const object = await bucket.get(previousKey ?? key);
  return object?.size ? object : null;
}

export async function appUnlock(req: Request, env: UnlockEnv, upstream: typeof fetch = fetch, now = Date.now()): Promise<Response> {
  if (!env.REVENUECAT_SECRET) return stop('REVENUECAT_SECRET_MISSING');
  if (env.APP_PURCHASES_ENABLED !== 'true') return stop('DW_STORE_NOT_SET_UP');
  if (!env.DOWNLOAD_SIGNING_SECRET || !env.DB || !env.PRODUCT_RELEASES) return stop('APP_DELIVERY_NOT_CONFIGURED');
  const secret = `app-unlock-v1:${env.DOWNLOAD_SIGNING_SECRET}`;
  try {
    if (req.method === 'GET') {
      const url = new URL(req.url);
      const signed = verifyDownloadToken(url.searchParams.get('token') ?? '', secret, now);
      const asset = APP_ASSETS.find(a => `dwapp:${a.id}` === signed?.entitlementId);
      if (!asset) return refused();
      const object = await releaseFile(env.PRODUCT_RELEASES, asset.key, 'previousKey' in asset ? asset.previousKey : undefined);
      if (!object) return stop('APP_PAID_ASSET_MISSING');
      return new Response(object.body, { headers: {
        'content-type': asset.key.endsWith('.json') ? 'application/json' : 'application/zip',
        'content-length': String(object.size), 'cache-control': 'private, no-store',
        'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
      } });
    }
    if (req.method !== 'POST') return reply(405, { error: 'Method unavailable.' });
    const id = buyerId(req);
    if (!id) return refused();
    if (!await takeSlot(env.DB, 'app-unlock-ip', await callerKey(req.headers), { max: 20, windowS: 3600 }, Math.floor(now / 1000)) ||
        !await takeSlot(env.DB, 'app-unlock-day', 'all', { max: 10000, windowS: 86400 }, Math.floor(now / 1000))) {
      return reply(429, { error: 'Purchases are busy. Please try again later.' });
    }
    const read = await readPurchases(id, env.REVENUECAT_SECRET, upstream);
    // Our key refused is never the buyer's fault: a named stop, not a refusal she can't fix.
    if (read.state === 'key_rejected') return stop('REVENUECAT_KEY_REJECTED');
    if (read.state === 'unknown') return refused();
    if (read.state === 'unreadable') return reply(503, { error: 'Could not check your purchase. Please try again.' });
    const purchases = read.purchases;
    const sandbox = env.APP_SANDBOX_PURCHASES === 'true';
    const bought = confirmedEntitlements(purchases, now, sandbox);
    // A Play review grant (lib/review-unlock.ts) adds entitlements only while its row, its window and RevenueCat all
    // still say so; it never removes or changes what a purchase gives.
    const review = await reviewEntitlements(id, env, upstream, now);
    // A web purchase unlocked on this phone (lib/web-unlock.ts) adds full_plan only while its device row, the web
    // purchase (not refunded) and RevenueCat's grant all still say so. Skipped when a store purchase already covers it.
    const web = bought.includes('full_plan') ? [] : await webEntitlements(id, env, upstream, now);
    const active = (['full_plan', 'printables', 'day_of_kit'] as const).filter(name => bought.includes(name) || review.active.includes(name) || (web as string[]).includes(name));
    if (!active.length) return refused();
    if (active.includes('full_plan') && metricsEnabled(req, env)) {
      // Use the exact qualifying production purchase; never accept a client sales event.
      const sale = purchases.find(p => Object.hasOwn(grants, p.product) && grants[p.product].includes('full_plan') && qualifies(p, now, false));
      if (sale) {
        try { await recordAppUnlock(env.DB, { store: sale.store, product: sale.product, id: sale.id, purchasedAt: sale.purchasedAt }); }
        catch { console.error(JSON.stringify({ event: 'APP_METRICS_FAILED', stop: 'APP_METRICS_STORAGE_UNAVAILABLE', kind: 'unlock' })); }
      }
    }
    const expiresAt = now + 5 * 60000;
    // Relative URLs avoid trusting a request Host header for delivery destinations.
    const downloads = APP_ASSETS.filter(a => active.includes(a.entitlement as Entitlement)).map(a => ({
      id: a.id, path: `/api/app-unlock?token=${encodeURIComponent(createDownloadToken(`dwapp:${a.id}`, expiresAt, secret))}`,
    }));
    // A new event is an extra event for a buyer whose first (non-consumable) full plan
    // is confirmed; on its own a consumable changes nothing in this reply.
    const newEvents = active.includes('full_plan') ? await confirmedNewEvents(purchases, now, sandbox) : [];
    // A review grant pays for ONE new event: its token is fixed per (code version, ID), so it binds to one event only.
    if (review.idHash && review.active.includes('full_plan')) newEvents.push(await reviewEventToken(env, review.idHash));
    return reply(200, { active, expiresAt, downloads, newEvents });
  } catch { return reply(503, { error: 'Could not check your purchase. Please try again.' }); }
}
