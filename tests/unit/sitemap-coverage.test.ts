import { describe, expect, it } from 'vitest';
import catalog from '@/data/products/product_catalog.json';
import { plannerLandings } from '@/data/planner-landings';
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

  it('lists every product page in the catalog on the host that sells it', () => {
    const products = catalog.products.filter((product) => 'domain' in product && product.route.startsWith('/products/'));
    expect(products.length).toBeGreaterThan(5);
    const missing = products.filter((product) => !paths[(product as { domain: string }).domain]?.includes(product.route)).map((product) => product.route);
    expect(missing).toEqual([]);
  });
});
