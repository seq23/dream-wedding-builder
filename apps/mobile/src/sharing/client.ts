import { decryptPlan, encryptPlan, newShareKey, SHARE_ORIGIN, SHARE_UNAVAILABLE, validateLink, type ShareLink, type SecureRandom } from './crypto';
import { SharingNotice } from './notice';

const MAX_BYTES = 256 * 1024; // same cap as the server (lib/plan-share.ts)
export class ShareConflict extends Error {}
/** A confirmed missing capability, distinct from a temporary server/network failure.
 * Keep the public message identical to wrong-key failures. */
export class ShareMissing extends SharingNotice {
  constructor() { super(SHARE_UNAVAILABLE); }
}
/** The answers the server names (lib/plan-share.ts `code`), in the words this phone shows for them. */
const REFUSALS = {
  link_used: 'This link has already been used. Ask your partner for a new one.',
  invite_expired: 'This link is too old. Ask your partner for a new one.',
  already_shared: 'This purchase is already sharing a plan. End the old link and send a new one.',
  not_bought: 'Sharing comes with the full plan. Restore your purchase and try again.',
  purchase_unchecked: 'Your purchase could not be checked just now. Try again soon.',
  refunded: 'This purchase was refunded, so sharing has ended. Your ticks are still on this phone.',
  busy: 'Sharing is busy. Your changes are safe on this phone.',
} as const;
export type ShareCode = keyof typeof REFUSALS;
export class ShareRefused extends SharingNotice {
  constructor(readonly code: ShareCode) { super(REFUSALS[code]); }
}
/** Whether the second phone has joined, as the server last said. */
export type Partner = 'waiting' | 'joined' | 'left';
/** `plaintext` is null when the server says the revision this phone holds is still the latest (204).
 * `expiresAt` is when the server deletes the shared copy unless the owner's phone keeps it alive. */
export interface SharedRevision { plaintext: string | null; revision: number; partner?: Partner; expiresAt?: number; joinedAt?: number; serverAt?: number }
/** The secret the server gave this phone: who may read, change or end the share. */
const SECRET = /^[a-f0-9]{64}$/;
/** Ciphertext is not proof of purchase. The join coordinator must keep shared
 * access separate from personal purchases, and revoke it on a missing share. */
export function shareClient(rng: SecureRandom, transport: typeof fetch = fetch, timeoutMs = 15000) {
  async function request(method: string, id?: string, payload?: object, auth: { secret?: string; buyer?: string } = {}, held?: number): Promise<{ data: Record<string, unknown> | null; headers: Headers }> {
    const body = payload ? JSON.stringify(payload) : undefined;
    if (body && new TextEncoder().encode(body).length > MAX_BYTES) throw new SharingNotice('Shared plan is too large.');
    // A create must also fit later reads and updates, including the largest
    // supported revision, rather than only the smaller POST envelope.
    if (payload && 'ciphertext' in payload) {
      const envelope = JSON.stringify({ ciphertext: payload.ciphertext, revision: Number.MAX_SAFE_INTEGER });
      if (new TextEncoder().encode(envelope).length > MAX_BYTES) throw new SharingNotice('Shared plan is too large.');
    }
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      return await Promise.race([
        (async () => {
          // Construct afresh: never pass an invite URL or its fragment to fetch.
          const url = `${SHARE_ORIGIN}/api/plan-share${id ? `?id=${id}${held ? `&revision=${held}` : ''}` : ''}`;
          const headers: Record<string, string> = { 'content-type': 'application/json' };
          if (auth.secret !== undefined) headers['x-share-secret'] = auth.secret;
          if (auth.buyer !== undefined) headers.authorization = `Bearer ${auth.buyer}`;
          const response = await transport(url, { method, body, headers, signal: controller.signal, redirect: 'error', credentials: 'omit' });
          // 404 is final whatever the body says; every other answer is read, for its `code`.
          if (response.status === 404) throw new ShareMissing();
          // Unchanged since the revision this phone named: no body. Only an answer to that question counts.
          if (response.status === 204 && held) return { data: null, headers: response.headers };
          let text = ''; let size = 0;
          const decoder = new TextDecoder();
          if (!response.body) {
            // React Native's built-in fetch exposes text(), but no body stream.
            text = await response.text();
            if (new TextEncoder().encode(text).length > MAX_BYTES) throw new SharingNotice(SHARE_UNAVAILABLE);
          } else {
            reader = response.body.getReader();
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              size += value.byteLength;
              if (size > MAX_BYTES) throw new SharingNotice(SHARE_UNAVAILABLE);
              text += decoder.decode(value, { stream: true });
            }
            text += decoder.decode();
          }
          let data: unknown;
          try { data = JSON.parse(text); } catch { data = undefined; }
          const object = data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : undefined;
          if (!response.ok) {
            const code = object?.code;
            if (typeof code === 'string' && Object.hasOwn(REFUSALS, code)) throw new ShareRefused(code as ShareCode);
            // A server that is down or full says nothing about the plan: never "unavailable", never "ended".
            if (response.status === 429 || response.status >= 500) throw new ShareRefused('busy');
            if (response.status === 409) throw new ShareConflict('Read the latest plan and merge before trying again.');
            if (response.status === 410) throw new ShareMissing();
            throw new SharingNotice(SHARE_UNAVAILABLE);
          }
          if (!object) throw new SharingNotice(SHARE_UNAVAILABLE);
          return { data: object, headers: response.headers };
        })(),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new SharingNotice('No connection. Try sharing again when you are online.')), timeoutMs); }),
      ]);
    } finally {
      clearTimeout(timer); controller.abort();
      if (reader) void reader.cancel().catch(() => {});
    }
  }
  const revision = (value: unknown): number => {
    if (!Number.isSafeInteger(value) || Number(value) < 1) throw new SharingNotice(SHARE_UNAVAILABLE);
    return Number(value);
  };
  const secretOf = (value: unknown): string => {
    if (typeof value !== 'string' || !SECRET.test(value)) throw new SharingNotice(SHARE_UNAVAILABLE);
    return value;
  };
  /** Every request but an unchanged read answers with an object. */
  const answered = (data: Record<string, unknown> | null): Record<string, unknown> => {
    if (!data) throw new SharingNotice(SHARE_UNAVAILABLE);
    return data;
  };
  return {
    /** Opens a share for the buyer's purchase. `replace` ends the purchase's old share first. */
    async create(plaintext: string, buyer: string, options: { replace?: boolean; event?: string } = {}): Promise<{ link: ShareLink; secret: string }> {
      const key = newShareKey(rng);
      const data = answered((await request('POST', undefined, { ciphertext: encryptPlan(plaintext, key, rng), ...(options.replace ? { replace: true } : {}), ...(options.event ? { event: options.event } : {}) }, { buyer })).data);
      revision(data.revision);
      return { link: validateLink({ id: typeof data.id === 'string' ? data.id : '', key }), secret: secretOf(data.secret) };
    },
    /** Takes the one partner place. The link is used up once the server answers. */
    async join(link: ShareLink): Promise<string> {
      validateLink(link);
      return secretOf(answered((await request('POST', link.id)).data).secret);
    },
    /** `held` asks "anything newer than this?", so a quiet sync downloads nothing. */
    async read(link: ShareLink, secret: string, held?: number): Promise<SharedRevision> {
      validateLink(link);
      if (held !== undefined) revision(held);
      const { data, headers } = await request('GET', link.id, undefined, { secret: secretOf(secret) }, held);
      const partner = headers.get('x-share-partner'), expires = Number(headers.get('x-share-expires'));
      const joinedAt = Number(headers.get('x-share-joined')), serverAt = Date.parse(headers.get('date') ?? '');
      const about = { ...(partner === 'waiting' || partner === 'joined' || partner === 'left' ? { partner: partner as Partner } : {}), ...(Number.isSafeInteger(expires) && expires > 0 ? { expiresAt: expires } : {}),
        ...(Number.isSafeInteger(joinedAt) && joinedAt > 0 ? { joinedAt } : {}), ...(Number.isFinite(serverAt) ? { serverAt } : {}) };
      if (!data) return { plaintext: null, revision: held!, ...about };
      if (typeof data.ciphertext !== 'string') throw new SharingNotice(SHARE_UNAVAILABLE);
      return { plaintext: decryptPlan(data.ciphertext, link.key), revision: revision(data.revision), ...about };
    },
    async write(link: ShareLink, secret: string, plaintext: string, baseRevision: number): Promise<number> {
      validateLink(link); revision(baseRevision);
      const data = answered((await request('PUT', link.id, { ciphertext: encryptPlan(plaintext, link.key, rng), revision: baseRevision }, { secret: secretOf(secret) })).data);
      const next = revision(data.revision);
      if (next !== baseRevision + 1) throw new SharingNotice(SHARE_UNAVAILABLE);
      return next;
    },
    /** The owner's daily check: the server confirms the purchase and pushes the end date out. */
    async renew(link: ShareLink, secret: string, buyer: string): Promise<number> {
      validateLink(link);
      const data = answered((await request('PATCH', link.id, undefined, { secret: secretOf(secret), buyer })).data);
      if (!Number.isSafeInteger(data.expiresAt)) throw new SharingNotice(SHARE_UNAVAILABLE);
      return Number(data.expiresAt);
    },
    /** The owner's secret deletes the server copy; the partner's ends only the partner's access. */
    async remove(link: ShareLink, secret: string): Promise<void> {
      validateLink(link);
      const data = answered((await request('DELETE', link.id, undefined, { secret: secretOf(secret) })).data);
      if (data.ok !== true) throw new SharingNotice(SHARE_UNAVAILABLE);
    },
  };
}
