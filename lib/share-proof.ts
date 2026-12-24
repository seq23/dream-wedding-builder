import { confirmedEntitlements, confirmedNewEvents, readPurchases, type UnlockEnv } from './app-unlock';
import { reviewEntitlements, reviewEventToken } from './review-unlock';
import { refundedWebPurchase, webPurchase } from './web-unlock';

export type ShareEnv = UnlockEnv & {
  APP_SHARING_ENABLED?: string;
  /** Sharing has its own sandbox switch: APP_SANDBOX_PURCHASES can be on for store review,
   * and that must not let a free test purchase open a share on the live service. */
  APP_SHARING_SANDBOX?: string;
  /** The signing secret used before the last replacement: docs/app-sharing-secret.md. */
  DOWNLOAD_SIGNING_SECRET_PREVIOUS?: string;
};

/** What the server itself confirmed about one buyer. Every purchase is a keyed hash; raw ids never leave here. */
export interface Proof {
  /** Purchases that pay for the couple's plan, in a fixed order: the first one holds the share. */
  full: string[];
  /** Extra events (dw_new_event): the server-made event token the phone already holds, to that purchase. */
  events: Map<string, string>;
  /** Purchases clearly refunded. */
  refunded: Map<string, 'full' | 'event'>;
  /** The same purchases as the previous signing secret hashed them: old hash to the one used now. */
  renamed: Map<string, string>;
  /** A source could not be read, so "not found" here is not "did not buy". */
  incomplete: boolean;
}

async function purchaseHash(secret: string, ...parts: string[]): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`share-purchase-v1:${JSON.stringify(parts)}`));
  return Array.from(new Uint8Array(mac), b => b.toString(16).padStart(2, '0')).join('');
}

function unchecked(stop: string): null {
  console.error(JSON.stringify({ event: 'NAMED_STOP', stop, where: 'app-share' }));
  return null;
}

/** Asks RevenueCat (and, for web buyers and store reviewers, the same records the app unlock uses) what this
 * buyer paid for. null = couldn't check. Nothing the phone says about its purchases is read. */
export async function shareProof(id: string, env: ShareEnv, upstream: typeof fetch, now: number): Promise<Proof | null> {
  const proof: Proof = { full: [], events: new Map(), refunded: new Map(), renamed: new Map(), incomplete: false };
  if (!env.REVENUECAT_SECRET) return unchecked('REVENUECAT_SECRET_MISSING');
  if (env.APP_PURCHASES_ENABLED !== 'true') return unchecked('DW_STORE_NOT_SET_UP');
  if (!env.DOWNLOAD_SIGNING_SECRET) return unchecked('APP_DELIVERY_NOT_CONFIGURED');
  const previous = env.DOWNLOAD_SIGNING_SECRET_PREVIOUS;
  const hash = async (...parts: string[]) => {
    const current = await purchaseHash(env.DOWNLOAD_SIGNING_SECRET!, ...parts);
    if (previous) proof.renamed.set(await purchaseHash(previous, ...parts), current);
    return current;
  };
  const read = await readPurchases(id, env.REVENUECAT_SECRET, upstream);
  if (read.state === 'key_rejected') return unchecked('REVENUECAT_KEY_REJECTED');
  if (read.state === 'unreadable' || (read.state === 'read' && !read.listed)) return unchecked('REVENUECAT_UNREADABLE');
  const purchases = read.state === 'read' ? [...read.purchases].sort((a, b) => a.purchasedAt - b.purchasedAt || a.id.localeCompare(b.id)) : [];
  const sandbox = env.APP_SHARING_SANDBOX === 'true';
  const eventTokens: [string, string][] = [];
  for (const p of purchases) {
    const key = () => hash('store', p.store, p.storeId);
    const paysForPlan = (status: string, allowSandbox: boolean) => confirmedEntitlements([{ ...p, status }], now, allowSandbox).includes('full_plan');
    if (p.status === 'refunded') {
      if (p.product === 'dw_new_event') proof.refunded.set(await key(), 'event');
      else if (paysForPlan('owned', true)) proof.refunded.set(await key(), 'full');
    } else if (paysForPlan(p.status, sandbox)) {
      proof.full.push(await key());
    } else {
      const [token] = await confirmedNewEvents([p], now, sandbox);
      if (token) eventTokens.push([token, await key()]);
    }
  }
  const web = await webPurchase(id, env, upstream, now);
  if (web.state === 'active') proof.full.push(await hash('web', web.purchase));
  if (web.state === 'unchecked') proof.incomplete = true;
  const webRefund = await refundedWebPurchase(id, env);
  if (webRefund) proof.refunded.set(await hash('web', webRefund), 'full');
  const review = await reviewEntitlements(id, env, upstream, now);
  if (review.unreadable) proof.incomplete = true;
  if (review.idHash && review.active.includes('full_plan')) {
    proof.full.push(await hash('review', env.REVIEW_CODE_VERSION ?? '', review.idHash));
    const token = await reviewEventToken(env, review.idHash);
    eventTokens.push([token, await hash('review-event', token)]);
  }
  // An extra event is for a buyer whose full plan is confirmed, as in the app unlock.
  if (proof.full.length) for (const [token, key] of eventTokens) proof.events.set(token, key);
  return proof;
}
