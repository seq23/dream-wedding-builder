// A partner's link is `https://weddingplannerfree.com/?ref=WED-XXXXXX` (Boss OS outreach/referrals).
// The visit keeps the code in a first-party cookie (middleware.ts), checkout carries it into
// Stripe, and the paid webhook queues it for Boss OS (app/api/stripe-webhook/partner-outbox.ts).
// Website only: App Store and Google Play purchases are not traced.
// Readable by the page on purpose: our product pages live on four domains with separate cookie
// jars, so components/PartnerLinkCarry.tsx puts `ref` back on a link to a sibling domain.

export const PARTNER_COOKIE = 'dwb_ref';
export const PARTNER_COOKIE_MAX_AGE = 30 * 86400; // no term sets one; the brief's default

// The shape Boss OS mints: WED- plus six of an alphabet with no 0, O, 1, I or L.
const CODE = /^WED-[A-HJKMNP-Z2-9]{6}$/;

/** The code in its stored form, or null for anything that is not shaped like one. */
export function cleanPartnerCode(value: string | null | undefined): string | null {
  const v = String(value ?? '').trim().toUpperCase();
  return CODE.test(v) ? v : null;
}

/** `href` with the visitor's code added, or null when the link should be left alone. */
export function withPartnerRef(href: string, hereHost: string, cookie: string, ourHosts: readonly string[]): string | null {
  const code = cleanPartnerCode(cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${PARTNER_COOKIE}=`))?.slice(PARTNER_COOKIE.length + 1));
  if (!code) return null;
  let url: URL;
  try { url = new URL(href); } catch { return null; }
  if (url.hostname === hereHost || !ourHosts.includes(url.hostname) || url.searchParams.has('ref')) return null;
  url.searchParams.set('ref', code);
  return url.toString();
}
