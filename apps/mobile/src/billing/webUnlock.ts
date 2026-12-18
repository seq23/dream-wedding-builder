import { SERVER_ORIGIN } from '../server';
// The full plan code (docs/WEB_TO_APP_UNLOCK.md in the repo root). A couple who already have the full plan from
// weddingplannerfree.com get a 10-character code on their order page. On the full-plan screen, while this wedding is
// not paid for and the server says the code door is switched on, a small "Have a full plan code?" link opens a code
// box. The app sends only the typed code and RevenueCat's anonymous purchase ID; the server (lib/web-unlock.ts)
// checks the code against a live web purchase and asks RevenueCat for a dated grant. Then the app verifies exactly
// like the review code (checkout 'review'): the server door decides what is delivered. Nothing here decides "paid".
// Store rules: this screen never links to, prices or names a way to buy outside the store (Apple 3.1.3(b), Google
// Play payments policy). It only accepts a code, the way "Restore" accepts an earlier purchase.
export const WEB_UNLOCK_URL = `${SERVER_ORIGIN}/api/web-unlock`;
export type WebUnlockResult = 'unlocked' | 'wrong' | 'notActive' | 'usedUp' | 'slow' | 'tryAgain';
export const WEB_UNLOCK_LINK = 'Have a full plan code?';
export const WEB_UNLOCK_BUTTON = 'Use my code';
export const WEB_UNLOCK_MESSAGES: Record<Exclude<WebUnlockResult, 'unlocked'>, string> = {
  wrong: 'That code did not work. Check the 10 letters and numbers and try again.',
  notActive: 'This code is no longer active, so it cannot unlock the full plan.',
  usedUp: 'This code is already in use on the most phones it allows.',
  slow: 'Too many tries for now. Please wait a few minutes, then try again.',
  tryAgain: 'Could not check the code just now. Please try again in a minute.',
};
/** The server's alphabet: no I, L, O, 0 or 1, so nothing is misread. */
export const WEB_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE = new RegExp(`^[${WEB_CODE_ALPHABET}]{10}$`);
const ANON_ID = /^\$RCAnonymousID:[0-9a-f]{32}$/;

/** What she typed, as the server reads it: capitals, no spaces or dashes, at most 10 characters. */
export const cleanWebCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
/** Shown as two groups of five, the way the order page prints it. */
export const showWebCode = (raw: string) => { const c = cleanWebCode(raw); return c.length > 5 ? `${c.slice(0, 5)}-${c.slice(5)}` : c; };

/** The link exists on iOS and Android, with the store open, for an unpaid wedding (never on the new-event screen). */
export const webCodeAllowed = (os: string, storeAvailable: boolean, paid: boolean, newEvent: boolean) =>
  (os === 'ios' || os === 'android') && storeAvailable && !paid && !newEvent;

async function call(transport: typeof fetch, body?: string): Promise<Response> {
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 10_000);
  try {
    return body === undefined
      ? await transport(WEB_UNLOCK_URL, { signal: abort.signal })
      : await transport(WEB_UNLOCK_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: abort.signal });
  } finally { clearTimeout(timer); }
}

/** True only when the server answers 200: switched off, an error or no network all hide the link. */
export async function webCodeOpen(transport: typeof fetch = fetch): Promise<boolean> {
  try { return (await call(transport)).status === 200; } catch { return false; }
}

/** One redeem. Never throws: no network, a timeout or any odd answer is "try again", never "paid". */
export async function redeemWebCode(typed: string, appUserId: string | null, transport: typeof fetch = fetch): Promise<WebUnlockResult> {
  const code = cleanWebCode(typed);
  if (!CODE.test(code)) return 'wrong';
  if (!appUserId || !ANON_ID.test(appUserId)) return 'tryAgain';
  try {
    const res = await call(transport, JSON.stringify({ code, app_user_id: appUserId }));
    if (res.status === 200) return ((await res.json().catch(() => null)) as { unlocked?: boolean } | null)?.unlocked === true ? 'unlocked' : 'tryAgain';
    const error = ((await res.json().catch(() => null)) as { error?: string } | null)?.error;
    if (res.status === 403) return error === 'USED_UP' ? 'usedUp' : error === 'NOT_ACTIVE' ? 'notActive' : 'wrong';
    if (res.status === 429) return 'slow';
    return 'tryAgain';
  } catch { return 'tryAgain'; }
}
