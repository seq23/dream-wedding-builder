// The four "<rival> promo code" pages (panel 19 Dec 2026). Each test names the failure it catches.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: 'weddingplannerfree.com' }) }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('notFound'); }, usePathname: () => '/', useRouter: () => ({ push() {} }), useSearchParams: () => new URLSearchParams() }));

import { PromoCodePage } from '@/components/PromoCodePage';
import { promoCodePages, disclosureLine, staleRivalFacts, readDateMs } from '@/data/promo-code-pages';
import { productById } from '@/lib/products';
import { labelFor } from '@/lib/site-directory';
import { documentTitle } from '@/lib/seo';
import ownership from '@/data/seo/route_ownership.json';
import ledger from '@/data/seo/lastmod_ledger.json';

const html = (slug: string) => renderToStaticMarkup(<PromoCodePage page={promoCodePages.find((p) => p.slug === slug)!} />);
// Visible text: a small scanner (no tag-stripping regex): drops <script> bodies and every tag, decodes the apostrophe.
function text(markup: string): string {
  let out = '';
  let i = 0;
  while (i < markup.length) {
    if (markup[i] !== '<') { out += markup[i++]; continue; }
    const close = markup.indexOf('>', i);
    const tag = markup.slice(i + 1, close < 0 ? undefined : close).toLowerCase();
    if (tag.startsWith('script')) { const end = markup.toLowerCase().indexOf('</script', i); i = end < 0 ? markup.length : markup.indexOf('>', end) + 1; }
    else i = close < 0 ? markup.length : close + 1;
    out += ' ';
  }
  return out.split('&#x27;').join('’').split('&#39;').join('’').replace(/\s+/g, ' ');
}
const jsonLd = (markup: string) => [...markup.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].flatMap((m) => { const v = JSON.parse(m[1]); return Array.isArray(v) ? v : [v]; });
const SLUGS = ['the-knot-promo-code', 'zola-promo-code', 'joy-wedding-promo-code', 'aisle-planner-promo-code'];
// The panel's table (22 Dec 2026); The Knot takes the "$0 and 60 seconds" line until the owner says otherwise.
const ZERO = { h1: 'Skip the code: $0 and 60 seconds to your dated wedding plan.', first: 'No account, and no email needed to see it.' };
const PANEL: Record<string, { h1: string; first: string }> = {
  'the-knot-promo-code': ZERO,
  'zola-promo-code': ZERO,
  'joy-wedding-promo-code': { h1: 'Skip the code: 0 accounts, 60 seconds, one dated wedding plan.', first: 'Joy’s planning tools are free too. Ours starts without signing up.' },
  'aisle-planner-promo-code': { h1: 'Aisle Planner starts at $54.99 a month. For couples, this plan is $0.', first: 'It is built for professionals; this is for the two of you.' }
};

describe('promo-code pages', () => {
  it('has exactly the four panel pages', () => {
    expect(promoCodePages.map((p) => p.slug).sort()).toEqual([...SLUGS].sort());
  });

  it.each(SLUGS)('%s: the H1 is the panel headline, once', (slug) => {
    const markup = html(slug);
    expect((markup.match(/<h1[ >]/g) ?? []).length).toBe(1);
    expect(text(markup.match(/<h1[\s\S]*?<\/h1>/)![0]).trim()).toBe(PANEL[slug].h1);
    expect(jsonLd(markup).find((n) => n['@type'] === 'Article').headline).toBe(PANEL[slug].h1);
  });

  it.each(SLUGS)('%s: the small disclosure sits in the first screen, before any rival fact or later section', (slug) => {
    const markup = html(slug);
    const rival = promoCodePages.find((p) => p.slug === slug)!.rival;
    const disclosure = markup.indexOf('data-testid="promo-disclosure"');
    expect(disclosure).toBeGreaterThan(-1);
    expect(text(markup.slice(disclosure, disclosure + 400))).toContain(disclosureLine(rival));
    expect(disclosure).toBeLessThan(markup.indexOf('data-testid="promo-discounts"'));
    expect(markup.indexOf('data-testid="promo-first-screen"')).toBeLessThan(disclosure);
    // the disclosure is inside the first-screen header, not after it
    const header = markup.slice(markup.indexOf('data-testid="promo-first-screen"'), markup.indexOf('</header>'));
    expect(header).toContain('data-testid="promo-disclosure"');
    expect(header).toContain('data-testid="promo-planner-link"');
    expect(header).toContain('data-testid="promo-store-badges"');
  });

  it.each(SLUGS)('%s: the first line is the panel line, and the email ask for printing stays on the page', (slug) => {
    const markup = html(slug);
    expect(text(markup.match(/<p [^>]*data-testid="promo-first-line"[\s\S]*?<\/p>/)![0]).trim()).toBe(PANEL[slug].first);
    expect(text(markup)).toContain('Printing asks for your email once.');
  });

  it('a rival number in a headline shows its source and read date on the first screen', () => {
    const markup = html('aisle-planner-promo-code');
    const header = markup.slice(markup.indexOf('data-testid="promo-first-screen"'), markup.indexOf('</header>'));
    expect(header).toContain('href="https://www.aisleplanner.com/pricing"');
    expect(text(header)).toContain('read 22 Dec 2026');
    expect(promoCodePages.find((p) => p.slug === 'aisle-planner-promo-code')!.headlineFact!.text).toContain('$54.99');
  });

  it.each(SLUGS)('%s: says nothing about a rival tracking its users, and never sets our price beside theirs', (slug) => {
    const t = text(html(slug));
    expect(t).not.toMatch(/track(s|ed|ing)?\b|sells? your data|spam/i);
    expect(t).not.toContain('$9.99');
  });

  it.each(SLUGS)('%s: the button lands on the date step of the free planner, not on the quiz', (slug) => {
    const link = html(slug).match(/<a [^>]*data-testid="promo-planner-link"[^>]*>/)![0];
    expect(link).toMatch(/href="[^"]*\/free-wedding-planner#your-date"/);
  });

  it('every rival fact has an https source and a read date no older than 60 days; an old or unreadable one fails', () => {
    const day = Date.UTC(2026, 11, 22);
    expect(staleRivalFacts(day)).toEqual([]);
    expect(staleRivalFacts(day + 57 * 86_400_000)).toEqual([]);
    expect(staleRivalFacts(day + 90 * 86_400_000).length).toBeGreaterThan(0);
    expect(Number.isNaN(readDateMs('last week'))).toBe(true);
    const unreadable = [{ ...promoCodePages[1], rivalFacts: [{ ...promoCodePages[1].rivalFacts[0], read: 'last week' }] }];
    expect(staleRivalFacts(day, unreadable).length).toBe(1);
    const unsourced = [{ ...promoCodePages[1], rivalFacts: [{ ...promoCodePages[1].rivalFacts[0], sourceUrl: '' }] }];
    expect(staleRivalFacts(day, unsourced).length).toBe(1);
  });

  it('the rendered rival facts show their source link and read date', () => {
    for (const page of promoCodePages) for (const fact of page.rivalFacts) {
      const markup = html(page.slug);
      expect(markup).toContain(`href="${fact.sourceUrl}"`);
      expect(text(markup)).toContain(`read ${fact.read}`);
    }
  });

  it('The Knot page states only what its App Store listing showed (its website was unreadable)', () => {
    const knot = promoCodePages.find((p) => p.slug === 'the-knot-promo-code')!;
    expect(knot.rivalFacts.map((f) => f.sourceUrl)).toEqual(['https://apps.apple.com/us/app/id457941553']);
    expect(knot.rivalFacts[0].text).not.toMatch(/\$\d/);
  });

  it.each(SLUGS)('%s: no Coupon schema, offers only for our own planner ($0) and PDF (catalog price), no code shown', (slug) => {
    const markup = html(slug);
    const nodes = jsonLd(markup);
    expect(JSON.stringify(nodes)).not.toMatch(/Coupon|DiscountOffer|promoCode|discountCode/i);
    const offers = nodes.filter((n) => n['@type'] === 'Product');
    expect(offers.map((n) => n.offers.price)).toEqual(['0', String(productById('checklist-pdf')!.price)]);
    // no coupon-looking token ("SAVE20", "CODE: XYZ") anywhere a person reads
    expect(text(markup)).not.toMatch(/\b[A-Z]{3,}[0-9]{2,}\b|\bcode:\s*[A-Z0-9]{4,}/);
  });

  it.each(SLUGS)('%s: the PDF price on the page is the catalog price', (slug) => {
    const pdf = productById('checklist-pdf')!;
    const t = text(html(slug));
    expect(t).toContain(`${pdf.name}, $${pdf.price}`);
    expect(html(slug)).toContain(`href="${pdf.route}"`);
  });

  it.each(SLUGS)('%s: never offers invitations, a registry or a website as ours, and never says live or available now', (slug) => {
    const t = text(html(slug));
    expect(t).toContain('We don’t sell invitations, a registry or a wedding website');
    expect(t).not.toMatch(/available now|\blive now\b|\bnow live\b/i);
    expect(t).not.toMatch(/we (offer|sell|have) (an? )?(invitations|registry|wedding website)(?!,)/i);
  });

  it('Aisle Planner says its paid plans are for wedding pros; the others do not borrow that line', () => {
    expect(text(html('aisle-planner-promo-code'))).toContain('paid plans are for wedding pros');
    expect(text(html('zola-promo-code'))).not.toContain('paid plans are for wedding pros');
  });

  it('title and description stay inside the lengths seoMetadata accepts', () => {
    for (const page of promoCodePages) {
      expect(documentTitle(page.title).absolute.length, page.slug).toBeGreaterThanOrEqual(30);
      expect(documentTitle(page.title).absolute.length, page.slug).toBeLessThanOrEqual(65);
      expect(page.description.length, page.slug).toBeGreaterThanOrEqual(120);
      expect(page.description.length, page.slug).toBeLessThanOrEqual(160);
      expect(documentTitle(page.title).absolute.toLowerCase()).toContain(page.rival.toLowerCase());
    }
  });

  it('every page is in the sitemap source, the lastmod ledger and the footer directory', () => {
    const owned = new Set((ownership as { routes: { path: string; indexable: boolean }[] }).routes.filter((r) => r.indexable).map((r) => r.path));
    const paths = (ledger as { paths: Record<string, { source: string }> }).paths;
    for (const slug of SLUGS) {
      expect(owned.has(`/${slug}`), slug).toBe(true);
      expect(paths[`/${slug}`]?.source, slug).toBe(`app/${slug}/page.tsx`);
      expect(labelFor(`/${slug}`), slug).toBeTruthy();
    }
  });

  it('the served sitemap.xml and llms.txt each list all four pages', async () => {
    const llms = await import('@/app/llms.txt/route');
    const sitemap = await import('@/app/sitemap.xml/route');
    const req = (url: string) => new Request(url, { headers: { host: 'weddingplannerfree.com' } }) as never;
    const a = await (await llms.GET(req('https://weddingplannerfree.com/llms.txt'))).text();
    const b = await (await sitemap.GET(req('https://weddingplannerfree.com/sitemap.xml'))).text();
    for (const slug of SLUGS) { expect(a, `llms.txt ${slug}`).toContain(`https://weddingplannerfree.com/${slug})`); expect(b, `sitemap ${slug}`).toContain(`https://weddingplannerfree.com/${slug}</loc>`); }
  });
});
