import pageRescue from '@/data/seo/page_rescue.json';
import budgetRescue from '@/data/seo/budget_rescue.json';
import ownership from '@/data/seo/route_ownership.json';
import registry from '@/data/authority/content_registry.json';
import { shippingPages } from '@/lib/authority-registry';
import { products } from '@/lib/products';

export type SiteHost = keyof typeof ownership.hosts;
export const PARENT_HOST = ownership.parent_host as SiteHost;
export const CANONICAL_HOSTS = Object.keys(ownership.hosts) as SiteHost[];

export function normalizeHost(raw?: string | null): string {
  return String(raw ?? '').split(',')[0].trim().toLowerCase().split(':')[0];
}

export function apexHost(raw?: string | null): string {
  const host = normalizeHost(raw);
  return host.startsWith('www.') ? host.slice(4) : host;
}

export function isCanonicalHost(host: string): host is SiteHost {
  return CANONICAL_HOSTS.includes(host as SiteHost);
}

export function isPreviewHost(host: string): boolean {
  return !host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.pages.dev') || host.endsWith('.workers.dev') || /^127\./.test(host);
}

// Alias hosts are domains the Worker answers on but never publishes from.
//
// weddingpdfchecklist.com exists because five finished Kindle titles print
// https://weddingpdfchecklist.com/amazon/<slug> on their last page. The domain
// transposes the canonical one, and the link is inside EPUBs that are already
// on sale, so the only way to change it is to re-upload five books. The domain
// therefore has to answer - but it must not become a second copy of the site.
//
// Every request on an alias host is answered with a permanent redirect to the
// same path on its canonical host. Nothing renders here, so there is no second
// indexable copy to split rankings or confuse a canonical tag, and because the
// path survives the hop the canonical page records the visit under its own
// per-slug URL exactly as a direct arrival would.
export type AliasHostConfig = { redirects_to: SiteHost; status: number; indexable: boolean; reason: string; book_paths: string[]; keeps_serving?: string[] };
export const aliasHosts = (ownership.alias_hosts ?? {}) as Record<string, AliasHostConfig>;
export const ALIAS_HOSTS = Object.keys(aliasHosts);

export function isAliasHost(host: string): boolean {
  return Object.prototype.hasOwnProperty.call(aliasHosts, host);
}

// Returns the canonical host an alias host must redirect to, or null when the
// host is not an alias. Both the apex and its www. form resolve to the same
// target, because a reader who types www. in front of a printed URL must not
// land on a dead name.
export function aliasRedirectTarget(rawHost: string): SiteHost | null {
  const host = apexHost(rawHost);
  const alias = aliasHosts[host];
  if (!alias) return null;
  return isCanonicalHost(alias.redirects_to) ? alias.redirects_to : PARENT_HOST;
}

/** True when an alias host still answers this path in place (route_ownership.json keeps_serving). */
export function aliasKeepsServing(rawHost: string, pathname: string): boolean {
  const alias = aliasHosts[apexHost(rawHost)];
  return Boolean(alias?.keeps_serving?.some((prefix) => pathname.startsWith(prefix)));
}

/**
 * The one 301 an alias host answers with, or null when the host is not an alias
 * (or keeps serving the path). Page for page and straight to the FINAL URL: the
 * path's trailing slash is dropped and the host is whichever one owns the path now
 * (a satellite's own tool page goes to that satellite), so no request on an old
 * domain ever takes a second hop.
 */
export function aliasRedirectUrl(rawHost: string, pathname: string, search: string): string | null {
  const target = aliasRedirectTarget(rawHost);
  if (!target || aliasKeepsServing(rawHost, pathname)) return null;
  // A typed .html on a question page goes straight to its published URL (no second hop).
  const path = pathname === '/' ? '/' : pathname.replace(/\/+$/, '').replace(/^(\/questions\/[^/.]+)\.html$/, '$1') || '/';
  const host = canonicalHostForPath(path) ?? target;
  return `https://${host}${path}${search}`;
}

// Domains bought for the Builder (route_ownership.json builder_hosts). They never
// render: one 301 to the Builder's canonical URL, query kept, fragment set to the
// Builder step the domain is named for.
export type BuilderHostConfig = { target: string; fragment: string };
const builderHosts = Object.fromEntries(Object.entries((ownership as { builder_hosts?: Record<string, unknown> }).builder_hosts ?? {}).filter(([k]) => !k.startsWith('_'))) as Record<string, BuilderHostConfig>;
export const BUILDER_HOSTS = Object.keys(builderHosts);

/** The absolute URL a Builder domain redirects to, or null when the host is not one. */
export function builderRedirectUrl(rawHost: string, pathname: string, search: string): string | null {
  const host = apexHost(rawHost);
  const cfg = builderHosts[host];
  if (!cfg) return null;
  const path = pathname === '/' || pathname === '' ? cfg.target : pathname;
  const fragment = path === cfg.target && cfg.fragment ? `#${cfg.fragment}` : '';
  return `https://${PARENT_HOST}${path}${search}${fragment}`;
}

export const productsWithDomains = products.filter(
  (product): product is typeof product & { domain: SiteHost } => isCanonicalHost(product.domain)
);

export const hostConfig = ownership.hosts as Record<SiteHost, { root_action: string; root_target: string; product_id: string }>;

const routeOwners = new Map<string, SiteHost>(
  ownership.routes.map((route) => [route.path, route.host as SiteHost])
);
const productHosts = new Map<string, SiteHost>(
  productsWithDomains.map((product) => [product.id, product.domain])
);
// A guide lives on the main site unless route_ownership.json gives it to a
// satellite (and then only if it is in that satellite's own_tool_paths): the
// 2026-11-03 ruling keeps shared and general guides on weddingplannerfree.com.
// Until 2026-11-06 an unrouted guide fell back to its product's host, which is how
// general guides kept answering 200 on the satellites with self-canonicals.
const guideHosts = new Map<string, SiteHost>(
  registry.pages.map((page) => [page.slug, PARENT_HOST])
);

/** The paths a satellite host may serve: its hub, its product page and guides about its own tool. */
export function ownToolPaths(host: string): string[] {
  if (!isCanonicalHost(host) || host === PARENT_HOST) return [];
  return [...((ownership.hosts[host] as { own_tool_paths?: string[] }).own_tool_paths ?? [])];
}

/** The host whose page this guide is: the route table's owner, else the main site. */
export function hostForGuide(slug: string): SiteHost {
  return canonicalHostForPath(`/guides/${slug}`) ?? PARENT_HOST;
}

export function canonicalUrl(host: string, path = '/'): string {
  return `https://${host}${path === '/' ? '/' : path}`;
}

export function canonicalHostForPath(pathname: string): SiteHost | null {
  if (pathname === '/questions' || pathname.startsWith('/questions/')) return PARENT_HOST;
  const exact = routeOwners.get(pathname);
  if (exact) return exact;
  const guideMatch = pathname.match(/^\/guides\/([^/]+)\/?$/);
  if (guideMatch) return guideHosts.get(guideMatch[1]) ?? null;
  const productMatch = pathname.match(/^\/products\/([^/]+)\/?$/);
  if (productMatch) {
    const product = productsWithDomains.find((item) => item.id === productMatch[1]);
    return product?.domain ?? PARENT_HOST;
  }
  if (pathname.startsWith('/admin')) return PARENT_HOST;
  if (pathname.startsWith('/order') || pathname.startsWith('/dashboard') || pathname.startsWith('/pack')) return PARENT_HOST;
  if (pathname.startsWith('/shop') || pathname === '/free-wedding-planner' || pathname === '/photos') return PARENT_HOST;
  if (['/privacy', '/disclaimer', '/terms', '/refund-policy'].includes(pathname)) return PARENT_HOST;
  return null;
}

// The href a page on `fromHost` must emit for an internal `path` (which may carry
// a query and a hash). A path owned by another host is linked at its final URL on
// that host; a path the current host serves stays relative. Until 2026-09-25 the
// templates emitted every path relative, and the middleware 308'd each cross-host
// one: 21-27 /free-wedding-planner?... links per product host and 22 /products/*,
// /guides/* and hub links on weddingplannerfree.com, every one a redirect hop that
// Bing and the site audit reported. scripts/validators/validate_rendered_seo_contract.mjs
// fetches every network link on the built site and fails on any 3XX.
/**
 * The host a retired path's 301 lands on: the target's owner, or the main site when the
 * target has no single owner. Only `/` is like that (every host answers it), and a page
 * folded into `/` (Search Readiness f4: /trends, 25 Nov 2026) means weddingplannerfree.com's
 * homepage, never a satellite's hub.
 */
export function retiredTargetHost(target: string): string {
  return canonicalHostForPath(target.split(/[?#]/)[0]) ?? pageRescue.main_host;
}

export function hrefFrom(fromHost: string, path: string): string {
  if (!path.startsWith('/') || path.startsWith('//')) return path;
  const pathname = path.split(/[?#]/)[0];
  const retired = ({ ...budgetRescue.redirects, ...pageRescue.redirects } as Record<string, string>)[pathname];
  const current = isCanonicalHost(fromHost) ? fromHost : PARENT_HOST;
  if (retired) {
    // The same host middleware.ts sends a retired path to, so a link and its 301 agree.
    const owner = retiredTargetHost(retired);
    const rest = path.slice(pathname.length);
    return owner === current ? hrefFrom(fromHost, retired + rest) : `https://${owner}${retired}${rest}`;
  }
  // '/' on a product host redirects to that host's hub, so link the hub itself -
  // the destination a reader already reached, without the hop.
  if (pathname === '/' && hostConfig[current].root_action === 'redirect') return hostConfig[current].root_target;
  const owner = canonicalHostForPath(pathname);
  if (!owner || owner === current) return path;
  return `https://${owner}${path}`;
}

// The guide index links every page this returns, so it must return only pages
// that render. Unfiltered it linked the fan-out skeletons, which 404 - the same
// defect the sitemap had, on an internal-link surface instead of an external one.
export function guidesForHost(host: string) {
  const resolved = isCanonicalHost(host) ? host : PARENT_HOST;
  return shippingPages.filter((page) => canonicalHostForPath(`/guides/${page.slug}`) === resolved);
}

// The guides each satellite owns about its own tool. A satellite's /guides 301s to
// the main site's index (2026-11-03 ruling), and guidesForHost(PARENT_HOST) lists only
// main-site guides, so until 2026-11-07 these pages sat in no guide index at all:
// reachable only from their own satellite's pages and sitemap. The main index lists
// them from here, each at the host that serves it.
export function satelliteGuides() {
  return CANONICAL_HOSTS.filter((host) => host !== PARENT_HOST).flatMap((host) =>
    guidesForHost(host).map((page) => ({ host, page, url: canonicalUrl(host, `/guides/${page.slug}`) }))
  );
}

export function productForHost(host: string) {
  const resolved = isCanonicalHost(host) ? host : PARENT_HOST;
  return productsWithDomains.find((product) => product.domain === resolved);
}

export function hostForProduct(productId: string): SiteHost {
  return productHosts.get(productId) ?? PARENT_HOST;
}

export function currentSiteName(host: string): string {
  const product = productForHost(host);
  return product?.name ?? 'Dream Wedding Builder';
}
