// Search check q1 (b3 question headings, b5 visible FAQ, c6 named author): the pages the 24 Dec 2026 sample
// failed, rendered. A heading turned back into a label, an answer outside 40 to 60 words or a dropped
// FAQ or byline goes red here.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: 'weddingplannerfree.com' }) }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('notFound'); }, redirect: () => { throw new Error('redirect'); }, usePathname: () => '/', useRouter: () => ({ push() {} }), useSearchParams: () => new URLSearchParams() }));

import { hubs } from '@/lib/seo';
import { HubPage } from '@/components/seo/HubPage';
import Guide from '@/app/guides/[slug]/page';
import Methodology from '@/app/methodology/page';
import Shop from '@/app/shop/page';
import ProductPage from '@/app/products/[slug]/page';
import Jewish from '@/app/jewish-wedding-planning-checklist/page';
import Zola from '@/app/zola-vs-the-knot/page';
import GuidesIndex from '@/app/guides/page';
import { PromoCodePage } from '@/components/PromoCodePage';
import { BookKitPage } from '@/components/BookKitPage';
import { promoCodePages } from '@/data/promo-code-pages';
import { bookKits, kitIndexable } from '@/lib/book-kits';
import { plannerLandings } from '@/data/planner-landings';
import ledger from '@/data/seo/lastmod_ledger.json';

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const statements = (html: string) => [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)].map((m) => text(m[1])).filter((h) => !h.includes('?'));
const answers = (html: string) => [...html.matchAll(/<details\b[^>]*>\s*<summary[^>]*>[\s\S]*?<\/summary>([\s\S]*?)<\/details>/gi)].map((m) => text(m[1]).split(' ').length);
const faqBlocks = (html: string) => html.split('"FAQPage"').length - 1;
const guide = async (slug: string) => renderToStaticMarkup(await Guide({ params: Promise.resolve({ slug }) }));

function expectFaq(html: string) {
  const words = answers(html);
  expect(words.length).toBeGreaterThanOrEqual(3);
  expect(words.filter((n) => n < 40 || n > 60)).toEqual([]);
  expect(faqBlocks(html)).toBe(1);
}

describe('sampled pages keep the page shape', () => {
  it.each(['wedding-budget-calculator', 'wedding-budget-spreadsheet-categories', 'wedding-budget-template', 'wedding-seating-chart-template', 'wedding-day-timeline-template'])('guide %s: every H2 is a question', async (slug) => {
    expect(statements(await guide(slug))).toEqual([]);
  });

  it.each(['wedding-budget-spreadsheet', 'wedding-timeline-template'])('hub %s: every H2 is a question', (slug) => {
    expect(statements(renderToStaticMarkup(<HubPage slug={slug} page={hubs[slug]} />))).toEqual([]);
  });

  it('seating chart guide: FAQ answers are 40 to 60 words', async () => { expectFaq(await guide('wedding-seating-chart-template')); });

  it.each([['jewish checklist', Jewish], ['zola vs the knot', Zola]] as const)('%s: FAQ answers are 40 to 60 words', (_name, Page) => {
    expectFaq(renderToStaticMarkup(<Page />));
  });

  // d2, 27 Dec 2026: the short answer named the ketubah, aufruf, chuppah and license in one running sentence.
  it('jewish checklist: the parts in the short answer are a list', () => {
    const html = renderToStaticMarkup(<Jewish />);
    const answer = html.split('data-testid="landing-direct-answer"')[1].split('</section>')[0];
    const items = [...answer.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => text(m[1]));
    expect(items).toHaveLength(4);
    for (const [i, part] of ['ketubah', 'aufruf', 'chuppah', 'civil license'].entries()) expect(items[i]).toContain(part);
  });

  it('planner landing pages are dated from their words, not only their route file', () => {
    for (const { slug } of plannerLandings) {
      const entry = (ledger.paths as Record<string, { source: string }>)[`/${slug}`];
      // Pages with their own editorial or budget record are dated from that record instead.
      if (entry && entry.source.startsWith('app/')) expect(entry.source, slug).toContain(`data/planner-landings.ts#slug=${slug}`);
    }
    expect((ledger.paths as Record<string, { source: string }>)['/jewish-wedding-planning-checklist'].source).toContain('data/planner-landings.ts');
  });

  it('methodology: question headings, a FAQ and a named author', () => {
    const html = renderToStaticMarkup(<Methodology />);
    expect(statements(html)).toEqual([]);
    expectFaq(html);
    expect(html).toContain('rel="author"');
    expect(html).toContain('"author":');
  });

  it('shop: question headings and a visible FAQ', () => {
    const html = renderToStaticMarkup(<Shop />);
    expect(statements(html)).toEqual([]);
    expectFaq(html);
  });

  it.each(['checklist-pdf', 'budget-spreadsheet'])('product %s: the sample signup invites the reader with one question', async (slug) => {
    const html = renderToStaticMarkup(await ProductPage({ params: Promise.resolve({ slug }) }));
    const heading = html.match(/data-testid="sample-signup"[^>]*>[\s\S]*?<h2[^>]*>(.*?)<\/h2>/)?.[1];
    expect(heading).toMatch(/^Want to try 3 pages of (?:this|the) checklist free\?$/);
  });

  it('guide index: question headings and a visible FAQ', async () => {
    const html = renderToStaticMarkup(await GuidesIndex());
    expect(statements(html)).toEqual([]);
    expectFaq(html);
  });

  it.each(promoCodePages.map((p) => [p.slug, p] as const))('promo template %s: every H2 is a question', (_slug, page) => {
    expect(statements(renderToStaticMarkup(<PromoCodePage page={page} />))).toEqual([]);
  });

  it.each(bookKits.filter(kitIndexable).map((k) => [k.id, k] as const))('kit template %s: every H2 is a question', (_id, kit) => {
    expect(statements(renderToStaticMarkup(<BookKitPage kit={kit} />))).toEqual([]);
  });
});
