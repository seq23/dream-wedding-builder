import pageRescue from '@/data/seo/page_rescue.json';
import budgetRescue from '@/data/seo/budget_rescue.json';
import { NextRequest, NextResponse } from 'next/server';
import { aliasKeepsServing, aliasRedirectTarget, aliasRedirectUrl, apexHost, builderRedirectUrl, canonicalHostForPath, hostConfig, isCanonicalHost, isPreviewHost, retiredTargetHost } from '@/lib/site-config';
import { PATHNAME_HEADER } from '@/lib/pathname-header';
import { PIN_COOKIE, PIN_COOKIE_MAX_AGE, pinRefFromUrl } from '@/lib/pinterest-conversions';
import { PARTNER_COOKIE, PARTNER_COOKIE_MAX_AGE, cleanPartnerCode } from './app/api/checkout/partner-code';

// Search Console verification files must be served verbatim at each domain root.
// The matcher catches everything outside _next, so without a passthrough the
// host-ownership rules would redirect the verification request and Google would
// never see the file.
const passthroughPrefixes = ['/api/', '/_next/', '/google'];
// The first path segment of every route this app serves, which is what tells an
// unknown path from a real one before Next's router sees it. Kept honest by
// tests/unit/middleware-trailing-slash.test.ts, which reads the app directory and
// fails if a route segment is missing here or a dead one is left behind.
// The 8 Nov 2026 Kindle books print https://weddingplannerfree.com/amazon/<slug>/ (with a slash).
export const KINDLE_SLASH_PATHS = ['/amazon/courthouse-wedding-planner', '/amazon/wedding-vows', '/amazon/maid-of-honor-handbook'];

export const ROUTE_SEGMENTS = [
  'about', 'admin', 'aisle-planner-promo-code', 'amazon', 'api', 'app', 'apple-touch-icon.png', 'appy-couple-promo-code',
  'catholic-wedding-planning-checklist', 'chinese-tea-ceremony-wedding-checklist', 'courthouse-wedding',
  'dashboard', 'day-of-coordinator', 'day-of-handoff', 'disclaimer', 'editorial-policy', 'favicon.ico',
  'free-wedding-planner', 'full-plan', 'go', 'guides', 'hindu-wedding-timeline-and-checklist', 'icon-192.png',
  'icon-512.png', 'jewish-wedding-planning-checklist', 'is-zola-free', 'joy-wedding-promo-code', 'llms.txt',
  'maid-of-honor-duties', 'methodology', 'mexican-wedding-traditions-checklist', 'micro-wedding-planning',
  'name-change-after-marriage', 'nigerian-traditional-and-white-wedding', 'nikah-wedding-planning-checklist',
  'og.png', 'order', 'pack', 'photos', 'pinfeed', 'pinfeed.xml', 'planning-wedding-promo-code', 'printable-wedding-checklist', 'privacy',
  'products', 'questions', 'readiness-score', 'refund-policy', 'robots.txt', 'shop', 'site.webmanifest',
  'sitemap.xml', 'terms', 'the-knot-alternative', 'the-knot-promo-code', 'two-phones', 'wedding-alcohol-calculator',
  'wedding-budget-spreadsheet', 'wedding-budget-tradeoffs', 'wedding-checklist', 'wedding-checklist-pdf',
  'wedding-contract-checklist', 'wedding-cost-per-guest', 'wedding-guest-list-template', 'wedding-mc-script',
  'wedding-planner-cost', 'wedding-planning-apps-compared', 'wedding-planning-checklist', 'wedding-planning-reality-check',
  'wedding-seating-chart', 'wedding-timeline-template', 'wedding-to-do-list', 'wedding-vendor-tipping-guide',
  'wedding-without-a-coordinator', 'weddingwire-promo-code', 'who-pays-for-what-wedding', 'zola-alternative', 'zola-promo-code', 'zola-vs-the-knot'
];
// Per-host icons, manifest and share card (app/<file>/route.ts) answer on every host.
const passthroughExact = ['/favicon.ico', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/og.png', '/site.webmanifest'];

// The scheme the visitor actually used, as Cloudflare reports it to the Worker.
// Returns null when the request did not come through Cloudflare (local `next
// start`, tests), so nothing outside production is ever redirected by scheme.
export function visitorScheme(request: NextRequest): 'http' | 'https' | null {
  const visitor = request.headers.get('cf-visitor');
  if (visitor) {
    try {
      const scheme = JSON.parse(visitor)?.scheme;
      if (scheme === 'http' || scheme === 'https') return scheme;
    } catch { /* malformed header: fall through */ }
  }
  if (request.headers.get('cf-ray')) {
    const forwarded = (request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(':', '')).split(',')[0].trim().toLowerCase();
    if (forwarded === 'http' || forwarded === 'https') return forwarded;
  }
  return null;
}

/** Passes the request through with its pathname attached for app/layout.tsx. */
function withPathname(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set(PATHNAME_HEADER, request.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

/**
 * Question pages are static files, public/questions/<slug>.html, written by the search
 * loop. wrangler.jsonc runs the Worker first for /questions/* with html_handling "none",
 * so every host rule in this file applies to them (until 30 Nov 2026 the file was served
 * before the Worker and the old main domain answered 200, not its 301). On a host that
 * serves them, the published URL /questions/<slug> is rewritten to its file, which
 * OpenNext's asset resolver then serves; a typed .html answers one 301 to the clean URL.
 */
const QUESTION_PAGE = /^\/questions\/[^/.]+$/;
const QUESTION_FILE = /^(\/questions\/[^/.]+)\.html$/;
export function questionPage(request: NextRequest, pathname: string) {
  const typed = pathname.match(QUESTION_FILE);
  if (typed) {
    const url = new URL(request.url);
    url.pathname = typed[1];
    return NextResponse.redirect(url, 301);
  }
  if (!QUESTION_PAGE.test(pathname)) return null;
  const url = new URL(request.url);
  url.pathname = `${pathname}.html`;
  return NextResponse.rewrite(url);
}

/**
 * Trailing slashes, handled here rather than by Next's own redirect.
 *
 * Next answers any path ending in `/` with a 308 to the same path without it,
 * before middleware runs. For a real route that is correct and is kept. For a path
 * that does not exist it means a made-up URL answers 308 and only 404s on the
 * second hop, which is the soft-404 shape the Search Readiness audit reports
 * (2026-10-25: `/sr-check-...-nope/` → 308, not 404) and the reason a broken link
 * pointed at this site can look alive to whoever is checking. An unknown first
 * segment is now rewritten to the same path without the slash, so Next renders its
 * own 404 page with a 404 status at the URL that was asked for. `next.config.ts`
 * sets skipTrailingSlashRedirect so this runs at all.
 */
function trailingSlash(request: NextRequest, pathname: string) {
  if (pathname === '/' || !pathname.endsWith('/')) return null;
  const stripped = pathname.replace(/\/+$/, '') || '/';
  // A plain URL, not request.nextUrl.clone(): with skipTrailingSlashRedirect set,
  // NextURL remembers that the incoming path ended in a slash and puts it back when
  // the URL is serialised, so assigning the stripped pathname to a clone produced
  // `location: /about/` on a request for /about/ - a redirect to itself. Proved
  // against `next start` on 2026-10-25 before this line changed.
  const url = new URL(request.url);
  url.pathname = stripped;
  const segment = stripped.split('/')[1] ?? '';
  // Kindle companions whose book prints the URL WITH a slash answer that URL directly (200)
  // rather than 308: the reader typed it from a page. The canonical tag still names the bare path.
  if (KINDLE_SLASH_PATHS.includes(stripped)) return NextResponse.rewrite(url);
  if (ROUTE_SEGMENTS.includes(segment)) return NextResponse.redirect(url, 308);
  return NextResponse.rewrite(url);
}

// A visit from a pin (utm_source=pinterest) remembers which pin in a first-party
// cookie, so a later checkout or signup can be credited to it (lib/pinterest-conversions.ts).
export function middleware(request: NextRequest) {
  const response = route(request);
  const pin = pinRefFromUrl(request.nextUrl);
  if (pin) response.cookies.set(PIN_COOKIE, pin, { maxAge: PIN_COOKIE_MAX_AGE, path: '/', sameSite: 'lax', secure: true, httpOnly: true });
  // A partner's link (`?ref=`). The last well-formed code wins; a malformed one keeps the earlier.
  const partner = cleanPartnerCode(request.nextUrl.searchParams.get('ref'));
  if (partner) response.cookies.set(PARTNER_COOKIE, partner, { maxAge: PARTNER_COOKIE_MAX_AGE, path: '/', sameSite: 'lax', secure: true });
  return response;
}

function route(request: NextRequest) {
  const rawHost = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '';
  const originalHost = rawHost.split(',')[0].trim().toLowerCase().split(':')[0];
  const host = apexHost(originalHost);
  const pathname = request.nextUrl.pathname;

  // Resolve retired routes before host ownership and slash normalization: one 301
  // from any canonical sibling straight to the kept budget hub, preserving attribution.
  const normalized = pathname.replace(/\/+$/, '');
  const retired = ({ ...budgetRescue.redirects, ...pageRescue.redirects } as Record<string, string>)[normalized];
  if (retired && (isCanonicalHost(host) || aliasRedirectTarget(originalHost) || isPreviewHost(originalHost))) {
    const url = new URL(request.url);
    url.protocol = 'https:';
    url.host = retiredTargetHost(retired);
    url.port = '';
    url.pathname = retired;
    return NextResponse.redirect(url, 301);
  }

  // Preview hosts (Workers Builds branch previews on *.workers.dev, Pages, local)
  // render the branch but are never indexed: they would be a second copy of the
  // site, and a preview can carry a feature that is not live yet.
  if (isPreviewHost(originalHost)) {
    const res = questionPage(request, pathname) ?? withPathname(request);
    if (originalHost && !/^(localhost|127\.)/.test(originalHost)) res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return res;
  }

  // Alias hosts redirect before anything else, including the passthroughs below.
  // weddingpdfchecklist.com is printed inside five published Kindle EPUBs and is
  // attached to this Worker only so those links resolve; it must never render a
  // page, serve a robots.txt of its own, or carry a verification file, because
  // any of those would turn it into a second indexable copy of the site. The
  // path and query are preserved so a reader lands on the exact page the book
  // sent them to and the canonical URL is the one that gets recorded.
  // Builder domains (weddingplannerfree.com and friends) never render: one 301 to
  // the Builder's canonical URL. Before the passthroughs, so robots.txt and the
  // sitemap 301 too and the domain can never become a second indexable copy.
  const builderTarget = builderRedirectUrl(originalHost, pathname, request.nextUrl.search);
  if (builderTarget) return NextResponse.redirect(builderTarget, 301);

  // weddingplannerfree.com was the main site until 28 Nov 2026: it 301s page for
  // page like the Kindle alias, except /api/, which keeps answering in place for
  // shipped app builds, payment webhooks and old email links (a 301 turns a POST
  // into a GET). Those answers are never indexed.
  if (aliasKeepsServing(originalHost, pathname)) {
    const res = NextResponse.next();
    res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return res;
  }
  const aliasTarget = aliasRedirectUrl(originalHost, pathname, request.nextUrl.search);
  if (aliasTarget) return NextResponse.redirect(aliasTarget, 301);

  // Plain http must never render. Cloudflare's "Always Use HTTPS" is off for these
  // zones, so until 2026-09-25 http://<host>/<path> answered 200 with the same
  // title and description as the https page, and Bing reported
  // weddingseatingchartmaker.com/products/seating-chart-maker twice under rules
  // 113 and 117 (duplicate title, duplicate description) - one URL per scheme.
  // The scheme is read from what Cloudflare tells the Worker the visitor used
  // (cf-visitor, else x-forwarded-proto on a request that carries cf-ray), never
  // from nextUrl.protocol alone, because `next start` behind the link-graph and
  // SEO crawlers is plain http on 127.0.0.1 and must keep rendering there.
  if ((isCanonicalHost(host) || originalHost.startsWith('www.')) && visitorScheme(request) === 'http') {
    const url = request.nextUrl.clone();
    url.protocol = 'https:';
    url.host = isCanonicalHost(host) ? host : originalHost;
    url.port = '';
    return NextResponse.redirect(url, 301);
  }

  if (originalHost.startsWith('www.') && isCanonicalHost(host)) {
    const url = request.nextUrl.clone();
    url.protocol = 'https:';
    url.host = host;
    return NextResponse.redirect(url, 308);
  }

  if (!isCanonicalHost(host)) return withPathname(request);
  if (passthroughPrefixes.some((prefix) => pathname.startsWith(prefix)) || passthroughExact.includes(pathname)) return NextResponse.next();
  // After the passthroughs: the framework files and verification files carry no
  // trailing slash, and they must never be rewritten.
  const slashed = trailingSlash(request, pathname);
  if (slashed) return slashed;
  if (pathname === '/' && hostConfig[host].root_action === 'redirect') {
    const url = request.nextUrl.clone();
    url.pathname = hostConfig[host].root_target;
    return NextResponse.redirect(url, 308);
  }
  if (pathname === '/sitemap.xml' || pathname === '/robots.txt' || pathname === '/llms.txt') return withPathname(request);

  const owner = canonicalHostForPath(pathname);
  if (owner && owner !== host) {
    const url = request.nextUrl.clone();
    url.protocol = 'https:';
    url.host = owner;
    return NextResponse.redirect(url, 301);
  }

  return questionPage(request, pathname) ?? withPathname(request);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image).*)']
};
