// The main site moved from weddingchecklistpdf.com to weddingplannerfree.com on
// 28 Nov 2026 (owner: "lets just make weddingplannerfree the main site"), and
// aiweddingplannerfree.com became the domain that points at the free tool. These
// pin every hop a person or a crawler can take from an old address: ONE 301,
// page for page, straight to the final URL, and /api/ still answering on the old
// host for shipped app builds and payment webhooks.
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';
import { builderStepLinks } from '@/components/AppShell';

const hit = (host: string, path = '/', init: { method?: string; headers?: Record<string, string> } = {}) =>
  middleware(new NextRequest(`https://${host}${path}`, { method: init.method ?? 'GET', headers: { host, ...(init.headers ?? {}) } }));

/** Follows the middleware's redirects; returns every Location and the final status. */
function follow(host: string, path: string) {
  const hops: string[] = [];
  let res = hit(host, path);
  while ([301, 302, 307, 308].includes(res.status) && hops.length < 5) {
    const loc = new URL(res.headers.get('location')!);
    hops.push(loc.href);
    res = hit(loc.host, `${loc.pathname}${loc.search}`);
  }
  return { hops, status: res.status };
}

const OLD = 'weddingchecklistpdf.com';
const NEW = 'weddingplannerfree.com';

// Pages the old main site served on 28 Nov 2026 (its sitemap), one of each kind.
const MAIN_PATHS = [
  '/', '/free-wedding-planner', '/wedding-checklist', '/wedding-planning-checklist', '/wedding-checklist-pdf',
  '/printable-wedding-checklist', '/courthouse-wedding', '/maid-of-honor-duties', '/wedding-planner-cost',
  '/questions/free-wedding-checklist-pdf', '/privacy', '/terms', '/about', '/shop', '/products/checklist-pdf',
  '/amazon/courthouse-wedding-planner', '/full-plan', '/sitemap.xml', '/robots.txt', '/llms.txt'
];

describe('weddingchecklistpdf.com (the old main site)', () => {
  it.each(MAIN_PATHS)('%s is one 301 to the same path on weddingplannerfree.com', (path) => {
    const res = hit(OLD, path);
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe(`https://${NEW}${path}`);
  });

  it('www. and the query string are kept in the one hop', () => {
    const res = hit(`www.${OLD}`, '/free-wedding-planner?guests=120&season=summer');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe(`https://${NEW}/free-wedding-planner?guests=120&season=summer`);
  });

  it('plain http goes straight to https on the new host', () => {
    const res = hit(OLD, '/wedding-checklist', { headers: { 'cf-visitor': '{"scheme":"http"}', 'cf-ray': 'x' } });
    expect(res.headers.get('location')).toBe(`https://${NEW}/wedding-checklist`);
  });

  it('a page a tool site owns goes straight to that tool site, never via the new main site', () => {
    const res = hit(OLD, '/wedding-budget-spreadsheet');
    expect(res.status).toBe(301);
    expect(new URL(res.headers.get('location')!).host).toBe('weddingbudgetspreadsheet.com');
  });

  it('a trailing slash is dropped inside the same hop', () => {
    expect(hit(OLD, '/wedding-checklist/').headers.get('location')).toBe(`https://${NEW}/wedding-checklist`);
  });

  it.each(MAIN_PATHS.concat(['/wedding-budget-spreadsheet', '/wedding-checklist/']))('%s lands in one hop on a page that renders', (path) => {
    const { hops, status } = follow(OLD, path);
    expect(hops).toHaveLength(1);
    expect(status).toBe(200);
  });

  it('/api/ keeps answering in place (a 301 would turn app and webhook POSTs into GETs) and is never indexed', () => {
    for (const path of ['/api/stripe/webhook', '/api/review', '/api/app-plan-reach']) {
      const res = hit(OLD, path, { method: 'POST' });
      expect(res.status, path).toBe(200);
      expect(res.headers.get('location'), path).toBeNull();
      expect(res.headers.get('x-robots-tag'), path).toBe('noindex, nofollow');
    }
  });
});

describe('weddingplannerfree.com (the main site since 28 Nov 2026)', () => {
  it.each(MAIN_PATHS)('%s renders on the new host', (path) => {
    expect(hit(NEW, path).status).toBe(200);
  });
});

describe('Builder domains', () => {
  it.each([
    ['aiweddingplannerfree.com', `https://${NEW}/free-wedding-planner#ai-draft`],
    ['www.aiweddingplannerfree.com', `https://${NEW}/free-wedding-planner#ai-draft`],
    ['weddingplanningtimeline.com', `https://${NEW}/free-wedding-planner#your-date`]
  ])('%s / is one 301 to %s', (host, target) => {
    const res = hit(host);
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe(target);
  });

  it('keeps the seed in the query string', () => {
    expect(hit('aiweddingplannerfree.com', '/?guests=120&season=summer').headers.get('location')).toBe(`https://${NEW}/free-wedding-planner?guests=120&season=summer#ai-draft`);
  });

  it('robots.txt and the sitemap redirect too, so a Builder domain is never a second indexable copy', () => {
    for (const p of ['/robots.txt', '/sitemap.xml', '/dashboard']) {
      const res = hit('aiweddingplannerfree.com', p);
      expect(res.status).toBe(301);
      expect(res.headers.get('location')).toBe(`https://${NEW}${p}`);
    }
  });

  it('the Kindle alias goes straight to the new main site', () => {
    expect(hit('weddingpdfchecklist.com', '/amazon/wedding-day-timeline').headers.get('location')).toBe(`https://${NEW}/amazon/wedding-day-timeline`);
  });

  it('the live sites still render their own pages (no redirect away)', () => {
    for (const [host, path] of [['weddingbudgetspreadsheet.com', '/wedding-budget-spreadsheet'], ['weddingtimelinetemplate.com', '/wedding-timeline-template'], ['weddingseatingchartmaker.com', '/wedding-seating-chart'], [NEW, '/free-wedding-planner']]) {
      expect(hit(host, path).status, `${host}${path}`).toBe(200);
    }
  });

  it('each live site links to the matching Builder step on the new main site', () => {
    expect(builderStepLinks['weddingbudgetspreadsheet.com'].href).toMatch(/^https:\/\/weddingplannerfree\.com\/free-wedding-planner\?focus=Budget.*#step-3$/);
    expect(builderStepLinks['weddingtimelinetemplate.com'].href).toMatch(/#your-date$/);
    expect(builderStepLinks['weddingseatingchartmaker.com'].href).toMatch(/#step-0$/);
    expect(builderStepLinks[NEW].href).toMatch(/#your-date$/);
  });
});
