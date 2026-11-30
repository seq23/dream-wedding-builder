// Question pages (/questions/<slug>) are static HTML files in public/questions, written
// by the search loop. Cloudflare serves a static file BEFORE the Worker runs, so the
// host rules in middleware.ts never saw them: on 30 Nov 2026 every redirect-only host
// (weddingchecklistpdf.com after the move, the Kindle alias, the Builder domains, the
// satellites, www.) answered 200 with a full copy of each question page.
// wrangler.jsonc now sends /questions/* to the Worker first, and worker.ts asks this
// function what to do: one 301 to the same page on the main site, or null to serve the
// file. Kept free of the app's other modules so the Worker entry stays small.
import ownership from '../data/seo/route_ownership.json';
import pageRescue from '../data/seo/page_rescue.json';
import budgetRescue from '../data/seo/budget_rescue.json';

export const STATIC_PAGE_PREFIX = '/questions/';

const PARENT = ownership.parent_host;
const named = (o: Record<string, unknown> | undefined) => Object.keys(o ?? {}).filter((k) => !k.startsWith('_'));
// Every production host this Worker answers on. Anything else (workers.dev previews,
// localhost) is left alone, exactly as middleware.ts leaves preview hosts alone.
const KNOWN_HOSTS = new Set([...named(ownership.hosts), ...named(ownership.alias_hosts), ...named(ownership.builder_hosts as Record<string, unknown>)]);
const RETIRED = { ...budgetRescue.redirects, ...pageRescue.redirects } as Record<string, string>;

/**
 * The one 301 a question-page request gets, or null when the static file (or, for a
 * retired path, the app's own redirect) should answer. Query kept; trailing slash and
 * a typed .html dropped, so the target is the final URL and there is never a second hop.
 */
export function staticPageRedirect(rawHost: string, pathname: string, search: string, scheme: 'http' | 'https' | null): string | null {
  if (!pathname.startsWith(STATIC_PAGE_PREFIX)) return null;
  const host = String(rawHost ?? '').split(',')[0].trim().toLowerCase().split(':')[0];
  const apex = host.startsWith('www.') ? host.slice(4) : host;
  if (!KNOWN_HOSTS.has(apex)) return null;
  if (host === PARENT && scheme !== 'http') return null;
  const path = pathname.replace(/\.html$/i, '').replace(/\/+$/, '') || '/questions';
  // A retired question page has its own one-hop 301 in middleware.ts (to its kept page).
  if (RETIRED[path]) return null;
  return `https://${PARENT}${path}${search}`;
}

/** The scheme the visitor used, as Cloudflare reports it (cf-visitor); null off Cloudflare. */
export function cfVisitorScheme(request: Request): 'http' | 'https' | null {
  try {
    const scheme = JSON.parse(request.headers.get('cf-visitor') ?? 'null')?.scheme;
    return scheme === 'http' || scheme === 'https' ? scheme : null;
  } catch { return null; }
}
