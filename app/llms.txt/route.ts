import hubs from '@/data/seo/hub_pages.json';
import products from '@/data/products/product_catalog.json';

import { apexHost, guidesForHost, isCanonicalHost, PARENT_HOST } from '@/lib/site-config';
import { COMPARED_SLUG, comparedApps, promoCodePages } from '@/data/promo-code-pages';
import { plannerLandings } from '@/data/planner-landings';
import { bookKits, kitIndexable } from '@/lib/book-kits';
import { PLANNER_ABSOLUTE } from '@/lib/planner-seed';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  const raw = apexHost(request.headers.get('x-forwarded-host') ?? request.headers.get('host'));
  const host = isCanonicalHost(raw) ? raw : PARENT_HOST;
  const product = products.products.find((item) => 'domain' in item && item.domain === host);
  const ownedHubs = Object.entries(hubs.pages).filter(([, page]) => page.host === host);
  // Same rule as the sitemap: never hand a crawler a URL the router will 404.
  const ownedGuides = guidesForHost(host);
  // The free planner and the pages that define the method are the first things a
  // reader or an answer engine should be pointed at - they were absent from this
  // file entirely while it listed 24 guides.
  const ownedLandings = plannerLandings.filter((landing) => landing.host === host);
  const promoPages = host === PARENT_HOST ? promoCodePages : [];
  // Printable kits with no Kindle book are search pages; a book's companion kit is noindex and not listed.
  const ownedKits = bookKits.filter((kit) => kitIndexable(kit) && kit.domain === host);
  const lines = [
    `# ${product?.name ?? 'Dream Wedding Builder'}`,
    '',
    'Practical wedding planning guides, transparent paid-product previews, and protected working tools. Educational only; verify venue, vendor, contract, legal, dietary, accessibility, price, and timing requirements with the relevant source.',
    '',
    ...(host === PARENT_HOST ? ['## Free tool',
    `- [Free wedding planner, no account: constraint-first planning in your browser](${PLANNER_ABSOLUTE}): free with no account and no email; the printable copy asks an email once; the app’s full plan and the planning files cost money.`,
    `- [Dream Wedding phone app, dated wedding plan](https://${PARENT_HOST}/app): free to download, no account or email; optional one-time full plan per wedding, not a subscription. The app page distinguishes free and paid features and links the available app stores.`,
    `- [Constraint-first wedding planning: the method](https://${PARENT_HOST}/methodology)`,
    `- [The planning readiness score: inputs, weights, and what they mean](https://${PARENT_HOST}/readiness-score)`] : []),
    ...(ownedLandings.length ? ['', '## Questions answered in full on this domain', ...ownedLandings.map((landing) => `- [${landing.question}](https://${host}/${landing.slug})`)] : []),
    ...(promoPages.length ? ['', '## Promo code searches, answered', ...promoPages.filter((page) => !page.kind).map((page) => `- [${page.title}](https://${host}/${page.slug})`)] : []),
    ...(promoPages.length ? ['', '## Free plans and alternatives, compared', ...promoPages.filter((page) => page.kind).map((page) => `- [${page.title}](https://${host}/${page.slug}): ${page.description}`), `- [Wedding planning apps compared](https://${host}/${COMPARED_SLUG}): ${comparedApps.length} apps, what is free in each and what costs money.`] : []),
    ...(ownedKits.length ? ['', '## Printable kits', ...ownedKits.map((kit) => `- [${kit.name}, $${kit.price}: ${kit.headline}](https://${host}${kit.route})`)] : []),
    '',
    '## Priority pages',
    ...ownedHubs.map(([slug, page]) => `- [${page.title}](https://${host}/${slug})`),
    ...ownedGuides.slice(0, 24).map((page) => `- [${page.title}](https://${host}/guides/${page.slug})`),
    '',
    `- [All guides](https://${PARENT_HOST}/guides)`,
    `- [Sitemap](https://${host}/sitemap.xml)`
  ];
  return new Response(lines.join('\n') + '\n', { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=0, s-maxage=3600' } });
}
