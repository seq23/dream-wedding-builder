import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { REVENUECAT_PROJECT } from '@/lib/app-unlock';
import type { ShareEnv } from '@/lib/share-proof';

export const SECRET = 'sk_test_never_echoed';
export const SIGNING = 'signing-secret-for-share-tests-0123456789';
export const anon = (n: number) => `$RCAnonymousID:${n.toString(16).padStart(32, '0')}`;

/** Every migration in order on an in-memory database. batch() runs as one transaction, as D1's does. */
export function shareDb(before = '9999') {
  const raw = new DatabaseSync(':memory:');
  for (const f of readdirSync('migrations').filter(f => f.endsWith('.sql') && f < before).sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8').replace('PRAGMA foreign_keys = ON;', ''));
  const statement = (sql: string, args: unknown[] = []) => {
    // D1 binds ?1, ?2 by number. node:sqlite on Node 22.12 (the app's CI) cannot ("column index out of range"),
    // so each numbered mark becomes a plain one with its own copy of the value.
    const values: unknown[] = [];
    const plain = sql.replace(/\?(\d+)/g, (_, n) => { values.push(args[Number(n) - 1]); return '?'; });
    const bound = (values.length ? values : args) as never[];
    const exec = () => ({ meta: { changes: Number(raw.prepare(plain).run(...bound).changes) } });
    return { exec, run: async () => exec(), first: async () => (raw.prepare(plain).get(...bound) ?? null) as Record<string, unknown> | null };
  };
  const db = {
    prepare(sql: string) { return { ...statement(sql), bind: (...args: unknown[]) => statement(sql, args) }; },
    async batch(statements: unknown[]) {
      raw.exec('BEGIN');
      try { const out = (statements as { exec(): { meta: { changes: number } } }[]).map(s => s.exec()); raw.exec('COMMIT'); return out; }
      catch (error) { raw.exec('ROLLBACK'); throw error; }
    },
  };
  return { raw, db };
}

export type Purchase = { id: string; store_purchase_identifier: string; product_id: string; store: string; environment: string; status: string; purchased_at: number };
export const purchase = (n: number, over: Partial<Purchase> = {}): Purchase => ({
  id: `purch_rc_${n}`, store_purchase_identifier: `GPA.store-order-${n}`, product_id: 'prod_full', store: 'app_store',
  environment: 'production', status: 'owned', purchased_at: Date.parse('2026-11-01T00:00:00Z') + n, ...over,
});
const products = { items: [
  { id: 'prod_full', store_identifier: 'dw_full_plan' }, { id: 'prod_planner', store_identifier: 'dw_planner_printables' },
  { id: 'prod_event', store_identifier: 'dw_new_event' },
] };

/** A RevenueCat double: unknown customers are 404, `fail` breaks every call the given way. */
export function revenueCat() {
  const buyers = new Map<string, Purchase[]>();
  const entitled = new Map<string, unknown[]>();
  const rc: { buyers: typeof buyers; entitled: typeof entitled; calls: number; fail?: (url: string) => Response | Promise<Response> | undefined; upstream: typeof fetch } = {
    buyers, entitled, calls: 0,
    fail: undefined,
    upstream: (async (input: unknown): Promise<Response> => {
      const url = String(input);
      rc.calls++;
      if (!url.includes(`/projects/${REVENUECAT_PROJECT}/`)) throw Error('wrong project');
      const broken = rc.fail?.(url);
      if (broken) return broken;
      if (url.includes('/products')) return Response.json(products);
      const id = decodeURIComponent(url.split('/customers/')[1].split('/')[0]);
      if (url.includes('/active_entitlements')) return Response.json({ items: entitled.get(id) ?? [] });
      const list = buyers.get(id);
      return list ? Response.json({ items: list }) : Response.json({ type: 'resource_missing' }, { status: 404 });
    }) as typeof fetch,
  };
  return rc;
}

export const shareEnv = (db: ShareEnv['DB'], over: Partial<ShareEnv> = {}): ShareEnv => ({
  APP_SHARING_ENABLED: 'true', APP_PURCHASES_ENABLED: 'true', REVENUECAT_SECRET: SECRET, DOWNLOAD_SIGNING_SECRET: SIGNING, DB: db, ...over,
});
