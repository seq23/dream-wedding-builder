import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import ownership from '@/data/seo/route_ownership.json';
import rescue from '@/data/seo/page_rescue.json';
import { EXAMPLE_WEDDING_DAY, exampleDate, landingBySlug, plannerLandings } from '@/data/planner-landings';
import { TRADITION_PAGES, traditionPageBySlug } from '@/data/tradition-pages';
import { ROUTE_SEGMENTS } from '@/middleware';
import { landingMetadata } from '@/components/PlannerLandingPage';

vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
const { TraditionLinks } = await import('@/components/TraditionLinks');

const ROOT = join(__dirname, '../..');
const HOST = 'weddingplannerfree.com';
const SIX = TRADITION_PAGES.filter((p) => p.slug !== 'nigerian-traditional-and-white-wedding');
const sitemap = readFileSync(join(ROOT, 'artifacts/sitemaps/weddingplannerfree.com.xml'), 'utf8');
const packIds = [...readFileSync(join(ROOT, 'apps/mobile/src/traditionPacks.ts'), 'utf8').matchAll(/^\s*\{ id: '([a-z-]+)', name: '/gm)].map((m) => m[1]);
const textOf = (slug: string) => JSON.stringify(landingBySlug(slug));

describe('the seven tradition pages match the app\u2019s seven Tradition Packs', () => {
  it('has one page per pack, and no pack without a page', () => {
    expect(packIds.length).toBe(7);
    expect(TRADITION_PAGES.map((p) => p.packId).sort()).toEqual([...packIds].sort());
    expect(SIX.length).toBe(6);
  });
  it('every page is a landing on the main host, in the sitemap, in the rescue list, the middleware and route ownership as indexable', () => {
    for (const page of TRADITION_PAGES) {
      const landing = landingBySlug(page.slug);
      expect(landing, page.slug).toBeDefined();
      expect(landing!.host).toBe(HOST);
      expect(sitemap, page.slug).toContain(`<loc>https://${HOST}/${page.slug}</loc>`);
      expect(rescue.kept_paths_by_host[HOST], page.slug).toContain(`/${page.slug}`);
      expect(ROUTE_SEGMENTS, page.slug).toContain(page.slug);
      const route = ownership.routes.find((r: { path: string; host: string }) => r.path === `/${page.slug}` && r.host === HOST);
      expect(route, page.slug).toBeDefined();
      expect((route as { indexable?: boolean }).indexable).not.toBe(false);
      const robots = (landingMetadata(page.slug) as { robots?: unknown }).robots;
      expect(JSON.stringify(robots ?? { index: true }), page.slug).not.toMatch(/noindex|"index":false/);
    }
  });
});

describe('the cross-link block and the app call to action', () => {
  it('lists all seven traditions on every page, links the other six, never itself', () => {
    for (const page of TRADITION_PAGES) {
      const html = renderToStaticMarkup(<TraditionLinks host={HOST} slug={page.slug} />);
      for (const other of TRADITION_PAGES.filter((p) => p.slug !== page.slug)) expect(html, `${page.slug} -> ${other.slug}`).toContain(`href="/${other.slug}"`);
      expect(html).not.toContain(`href="/${page.slug}"`);
      expect(html).toContain('(this page)');
      expect((html.split('tradition-app-cta')[0].match(/<li[ >]/g) ?? []).length).toBe(7);
    }
  });
  it('names no price and no web checkout, and renders nothing for a page that is not a tradition page', () => {
    for (const page of TRADITION_PAGES) {
      const html = renderToStaticMarkup(<TraditionLinks host={HOST} slug={page.slug} />);
      expect(html, page.slug).not.toMatch(/\$\s?\d|\bUSD\b|\bper wedding\b|\bbuy\b/i);
      expect(html).toContain('tradition-store-badges');
    }
    expect(renderToStaticMarkup(<TraditionLinks host={HOST} slug="wedding-to-do-list" />)).toBe('');
    expect(traditionPageBySlug('wedding-to-do-list')).toBeUndefined();
  });
});

describe('the six new pages', () => {
  it('have a title of 30-65 characters and a description of 120-160, as the rendered-SEO check needs', () => {
    for (const { slug } of SIX) {
      const l = landingBySlug(slug)!;
      expect(l.title.length, slug).toBeGreaterThanOrEqual(30);
      expect(l.title.length, slug).toBeLessThanOrEqual(65);
      expect(l.description.length, slug).toBeGreaterThanOrEqual(120);
      expect(l.description.length, slug).toBeLessThanOrEqual(160);
    }
  });
  it('each cite at least two https sources, name no price, and use none of the words the panel banned', () => {
    for (const { slug } of SIX) {
      const l = landingBySlug(slug)!;
      expect(l.sources?.length ?? 0, slug).toBeGreaterThanOrEqual(2);
      for (const s of l.sources ?? []) expect(s.url, `${slug} ${s.label}`).toMatch(/^https:\/\/[a-z0-9.-]+\//);
      const text = textOf(slug);
      expect(text, slug).not.toMatch(/\$\s?\d/);
      expect(text, slug).not.toMatch(/exotic|colou?rful|authentic|must follow|required by (islam|judaism|hinduism)/i);
      expect(text, slug).toMatch(/vary|differ/i);
    }
  });
  it('carry a dated table worked back from the one example wedding day, in date order from the earliest', () => {
    for (const { slug } of SIX) {
      const rows = landingBySlug(slug)!.table?.rows ?? [];
      expect(rows.length, slug).toBeGreaterThanOrEqual(5);
      for (const row of rows) expect(row[1], `${slug} ${row[0]}`).toMatch(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), [A-Z][a-z]{2} \d{1,2}, 20\d\d$/);
      const times = rows.map((r) => Date.parse(`${r[1]} UTC`));
      expect(times, slug).toEqual([...times].sort((a, b) => a - b));
    }
  });
  it('no page repeats a sentence the app shows as a pack task', () => {
    const packs = readFileSync(join(ROOT, 'apps/mobile/src/traditionPacks.ts'), 'utf8');
    for (const task of [...packs.matchAll(/text: '([^']{25,})'/g)].map((m) => m[1])) for (const { slug } of SIX) expect(textOf(slug), task).not.toContain(task);
  });
});

describe('exampleDate', () => {
  it('is the example wedding day itself at 0, a Sunday that is neither Shabbat nor a Friday', () => {
    expect(EXAMPLE_WEDDING_DAY).toBe('2027-06-27');
    expect(exampleDate(0)).toBe('Sun, Jun 27, 2027');
    expect(exampleDate(1)).toBe('Sat, Jun 26, 2027');
  });
  it('crosses a month, a year and a US clock change without moving a day', () => {
    expect(exampleDate(30)).toBe('Fri, May 28, 2027');
    expect(exampleDate(3, '2027-01-02')).toBe('Wed, Dec 30, 2026');
    expect(exampleDate(1, '2027-03-15')).toBe('Sun, Mar 14, 2027');
    expect(exampleDate(1, '2027-11-08')).toBe('Sun, Nov 7, 2027');
    expect(exampleDate(1, '2028-03-01')).toBe('Tue, Feb 29, 2028');
  });
});
