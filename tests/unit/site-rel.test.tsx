import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SiteA, SiteHostProvider, SiteLink } from '@/components/SiteLink';
import { AppShell } from '@/components/AppShell';
import { OWN_HOSTS, siteRel } from '@/components/site-rel';
import ownership from '@/data/seo/route_ownership.json';
import ProductPage from '@/app/products/[slug]/page';
import { products } from '@/lib/products';

// Owner ruling 24 Dec 2026: links between the owner's own domains say nofollow.
const OTHER = 'https://weddingbudgetspreadsheet.com/wedding-budget-spreadsheet';

describe('links between the wedding domains', () => {
  it('knows every domain this deployment serves', () => {
    expect([...OWN_HOSTS].sort()).toEqual(Object.keys(ownership.hosts).sort());
  });

  it('marks another of our domains nofollow and keeps what rel already said', () => {
    expect(siteRel(OTHER, 'weddingplannerfree.com')).toBe('nofollow');
    expect(siteRel(OTHER, 'weddingplannerfree.com', 'noopener noreferrer')).toBe('noopener noreferrer nofollow');
    expect(siteRel(OTHER, 'weddingplannerfree.com', 'nofollow')).toBe('nofollow');
  });

  it('leaves the same domain, relative paths and other people alone', () => {
    expect(siteRel(OTHER, 'weddingbudgetspreadsheet.com')).toBeUndefined();
    expect(siteRel('/shop', 'weddingplannerfree.com')).toBeUndefined();
    expect(siteRel('https://apps.apple.com/app/id1', 'weddingplannerfree.com', 'noopener')).toBe('noopener');
  });

  it('answers for the domain the page is served on', () => {
    const html = renderToStaticMarkup(
      <SiteHostProvider host="weddingbudgetspreadsheet.com">
        <SiteA href={OTHER}>here</SiteA>
        <SiteLink href="https://weddingplannerfree.com/shop">main</SiteLink>
      </SiteHostProvider>
    );
    expect(html).toContain(`<a href="${OTHER}">here</a>`);
    expect(html).toContain('rel="nofollow" href="https://weddingplannerfree.com/shop"');
  });

  it.each(OWN_HOSTS)('every link the shell draws on %s to a sister domain is nofollow', (host) => {
    const html = renderToStaticMarkup(
      <SiteHostProvider host={host}>
        <AppShell siteHost={host as never} directory={[]}>page</AppShell>
      </SiteHostProvider>
    );
    const crossing = (html.match(/<a [^>]*>/g) ?? []).filter((tag) => {
      const target = tag.match(/href="https:\/\/([^/"]+)/)?.[1];
      return target && target !== host && (OWN_HOSTS as string[]).includes(target);
    });
    expect(crossing.length).toBeGreaterThan(0);
    for (const tag of crossing) expect(tag).toContain('nofollow');
  });

  // The live link check, 24 Dec 2026: the privacy link under the free sample on three
  // product pages was followed. The whole page is rendered, so any new link counts.
  it.each(products.map((product) => [product.id, product.domain] as const))(
    'every link on the %s product page to a sister domain is nofollow',
    async (slug, host) => {
      const page = await ProductPage({ params: Promise.resolve({ slug }) });
      const html = renderToStaticMarkup(<SiteHostProvider host={host}>{page}</SiteHostProvider>);
      const tags = html.match(/<a [^>]*>/g) ?? [];
      const privacy = tags.filter((tag) => /href="(https:\/\/weddingplannerfree\.com)?\/privacy"/.test(tag));
      expect(privacy.length).toBeGreaterThan(0);
      for (const tag of tags) {
        const target = tag.match(/href="https:\/\/([^/"]+)/)?.[1];
        if (target && target !== host && (OWN_HOSTS as string[]).includes(target)) expect(tag).toContain('nofollow');
      }
    }
  );
});
