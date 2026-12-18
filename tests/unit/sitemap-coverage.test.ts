import { describe, expect, it } from 'vitest';
import catalog from '@/data/products/product_catalog.json';
import { plannerLandings } from '@/data/planner-landings';
import { bookKits, bookKitById, kitIndexable, kitOnSale } from '@/lib/book-kits';
import { generateMetadata } from '@/app/products/[slug]/page';
import { sitemapPathsByHost } from '@/scripts/authority/sitemap-paths.mjs';

// The live sitemap went out without six planner pages and six product pages because
// nothing compared the pages we sell and publish with the list the sitemap is built from.
const paths = sitemapPathsByHost('.');

describe('every page we sell or publish is in its host sitemap', () => {
  it('lists every planner landing on its own host', () => {
    expect(plannerLandings.length).toBeGreaterThan(0);
    const missing = plannerLandings.filter((landing) => !paths[landing.host]?.includes(`/${landing.slug}`)).map((landing) => `${landing.host}/${landing.slug}`);
    expect(missing).toEqual([]);
  });

  // A kit with a Kindle book stays noindex and out of the sitemap (8 Nov 2026); a kit with no book is a search page.
  const searchable = (route: string) => kitIndexable(bookKitById(route.replace('/products/', ''))) || !bookKitById(route.replace('/products/', ''));
  it('lists every searchable product page in the catalog on the host that sells it', () => {
    const products = catalog.products.filter((product) => 'domain' in product && product.route.startsWith('/products/') && searchable(product.route));
    expect(products.map((p) => p.route)).toEqual(expect.arrayContaining(['/products/day-of-handoff-pack', '/products/contract-red-flag-pack', '/products/closeout-kit']));
    const missing = products.filter((product) => !paths[(product as { domain: string }).domain]?.includes(product.route)).map((product) => product.route);
    expect(missing).toEqual([]);
  });

  it('keeps the Kindle book companion kits out of the sitemap', () => {
    const companions = bookKits.filter((kit) => kitOnSale(kit) && kit.book_slug);
    expect(companions.map((kit) => kit.id).sort()).toEqual(['courthouse-wedding-kit', 'maid-of-honor-kit', 'wedding-vows-workbook']);
    expect(companions.filter((kit) => paths[kit.domain]?.includes(kit.route)).map((kit) => kit.id)).toEqual([]);
  });

  it('serves index,follow on a kit with no book and noindex on a book companion', async () => {
    const robots = async (slug: string) => (await generateMetadata({ params: Promise.resolve({ slug }) })).robots;
    for (const slug of ['day-of-handoff-pack', 'contract-red-flag-pack', 'closeout-kit']) expect(await robots(slug), slug).toMatchObject({ index: true, follow: true });
    for (const slug of ['courthouse-wedding-kit', 'wedding-vows-workbook', 'maid-of-honor-kit']) expect(await robots(slug), slug).toMatchObject({ index: false });
  });
});

describe('a searchable kit page carries Product and Offer data', () => {
  it('renders price, USD, InStock and its url from the kit row', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { BookKitPage } = await import('@/components/BookKitPage');
    const kit = bookKitById('day-of-handoff-pack')!;
    const html = renderToStaticMarkup(BookKitPage({ kit }) as never);
    const data = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(html)![1]);
    expect(data['@type']).toBe('Product');
    expect(data.offers).toMatchObject({ '@type': 'Offer', price: String(kit.price), priceCurrency: 'USD', availability: 'https://schema.org/InStock', url: `https://${kit.domain}${kit.route}` });
  });
});

describe('llms.txt lists the searchable kits and not the book companions', () => {
  it('names the three bookless kits on their host', async () => {
    const { GET } = await import('@/app/llms.txt/route');
    const body = await (await GET(new Request('https://weddingplannerfree.com/llms.txt', { headers: { host: 'weddingplannerfree.com' } }))).text();
    for (const route of ['/products/day-of-handoff-pack', '/products/contract-red-flag-pack', '/products/closeout-kit']) expect(body, route).toContain(`https://weddingplannerfree.com${route})`);
    for (const route of ['/products/courthouse-wedding-kit', '/products/wedding-vows-workbook', '/products/maid-of-honor-kit']) expect(body, route).not.toContain(route);
  });
});
