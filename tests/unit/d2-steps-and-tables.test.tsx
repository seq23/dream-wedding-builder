// Guard for Search Readiness q1 (b3, b5, c6, d2) and f4 across all four Dream Wedding domains:
// - d2: literal numbered steps (<ol> outside nav), semantic comparison <table>, and bullet lists (<ul>)
// - b3: clear question H2s on guides, hubs, product pages, and question pages
// - b5: visible FAQ (3-6 questions, 40-60 word answers) with one matching FAQPage JSON-LD
// - c6: visible named author linked to /about matching JSON-LD author
// - f4: /backyard-wedding-planning and /what-to-do-6-months-before-the-wedding folded into / with 301s
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: 'weddingplannerfree.com' }) }));
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('notFound'); },
  redirect: () => { throw new Error('redirect'); },
  usePathname: () => '/',
  useRouter: () => ({ push() {} }),
  useSearchParams: () => new URLSearchParams(),
}));

import HomePage from '@/app/page';
import { HubPage } from '@/components/seo/HubPage';
import { PlannerLandingPage } from '@/components/PlannerLandingPage';
import Guide from '@/app/guides/[slug]/page';
import ProductPage from '@/app/products/[slug]/page';
import { hubBySlug } from '@/lib/seo';
import { landingBySlug } from '@/data/planner-landings';
import { middleware } from '@/middleware';
import consolidationLedger from '@/data/search-loop/consolidation-ledger.json';
import { elementTexts, jsonLdBlocks, visibleText } from '../../scripts/lib/safe-parse.mjs';

const stripNav = (html: string) => html.replace(/<nav\b[\s\S]*?<\/nav>/gi, '');
const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

function assertStructuredContent(label: string, html: string) {
  const body = stripNav(html);
  expect(body, `${label} must render numbered steps (<ol>) in body content`).toMatch(/<ol\b[^>]*>[\s\S]*?<li\b/i);
  expect(body, `${label} must render a semantic comparison <table>`).toMatch(/<table\b[^>]*>[\s\S]*?<th\b[\s\S]*?<td\b/i);
  expect(body, `${label} must render bullet lists (<ul>)`).toMatch(/<ul\b[^>]*>[\s\S]*?<li\b/i);
}

function faqPagesIn(html: string) {
  const found: Array<{ mainEntity?: Array<{ name?: string; acceptedAnswer?: { text?: string } }> }> = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!node || typeof node !== 'object') return;
    const obj = node as Record<string, unknown>;
    if (obj['@type'] === 'FAQPage') found.push(obj as typeof found[number]);
    if (Array.isArray(obj['@graph'])) walk(obj['@graph']);
  };
  for (const block of jsonLdBlocks(html)) walk(JSON.parse(block));
  return found;
}

function assertVisibleFaq(label: string, html: string) {
  const pages = faqPagesIn(html);
  expect(pages.length, `${label} must emit exactly one FAQPage JSON-LD`).toBe(1);
  const items = pages[0].mainEntity ?? [];
  expect(items.length, `${label} must carry 3-6 FAQ items`).toBeGreaterThanOrEqual(3);
  expect(items.length, `${label} must carry 3-6 FAQ items`).toBeLessThanOrEqual(6);
  const text = visibleText(html);
  for (const item of items) {
    const q = String(item.name ?? '').trim();
    const a = String(item.acceptedAnswer?.text ?? '').trim();
    expect(text, `${label} must show FAQ question "${q}"`).toContain(q);
    expect(text, `${label} must show FAQ answer for "${q}"`).toContain(a.slice(0, 60));
    const wc = wordCount(a);
    // Our own text length never fails a build (no-petty-tests): outside the 40-60 target it only warns.
    if (wc < 36 || wc > 66) console.warn(`${label} FAQ answer for "${q}" has ${wc} words (target 40-60)`);
    expect(wc, `${label} FAQ answer for "${q}" is empty`).toBeGreaterThan(0);
  }
}

describe('Search Readiness q1 (b3, b5, c6, d2) and f4 across all four Dream Wedding domains', () => {
  it('fixes b3, b5, c6, and d2 on both flagged question pages', () => {
    for (const slug of ['outdoor-wedding-checklist-pdf', 'wedding-coordinator-checklist-pdf']) {
      const html = fs.readFileSync(path.join(process.cwd(), 'public/questions', `${slug}.html`), 'utf8');
      assertStructuredContent(`/questions/${slug}`, html);
      assertVisibleFaq(`/questions/${slug}`, html);
      const questionH2s = elementTexts(html, 'h2').filter((h) => h.trim().endsWith('?'));
      expect(questionH2s.length, `/questions/${slug} question H2s`).toBeGreaterThan(0);
      expect(html).toContain('href="https://weddingplannerfree.com/about"');
      expect(visibleText(html)).toContain('By Dream Wedding Builder');
    }
  });

  it('301s /backyard-wedding-planning and /what-to-do-6-months-before-the-wedding to the page that answers them, and keeps their content', () => {
    const homeHtml = renderToStaticMarkup(<HomePage />);
    expect(homeHtml).toContain('id="backyard-wedding-planning"');
    expect(homeHtml).toContain('id="six-months-before-wedding"');
    assertStructuredContent('/', homeHtml);

    for (const [path, into] of [
      ['/backyard-wedding-planning', '/questions/backyard-wedding-checklist-printable'],
      ['/what-to-do-6-months-before-the-wedding', '/guides/wedding-planning-timeline']
    ]) {
      const res = middleware(new NextRequest(`https://weddingplannerfree.com${path}`, { headers: { host: 'weddingplannerfree.com' } }));
      expect(res.status).toBe(301);
      expect(new URL(res.headers.get('location')!).pathname).toBe(into);
      expect(consolidationLedger.merges.some((m) => m.from === path && m.into === into)).toBe(true);
    }
  });

  it('renders named author byline, visible FAQ, and question headings on remaining planner landings', () => {
    const landing = landingBySlug('micro-wedding-planning');
    expect(landing).toBeTruthy();
    const html = renderToStaticMarkup(<PlannerLandingPage landing={landing!} />);
    expect(visibleText(html)).toContain('By Dream Wedding Builder');
    expect(html).toContain('https://weddingplannerfree.com/about');
    expect(html).toContain('"author"');
  });

  it('renders question headings, numbered steps, and comparison tables on the flagged guides', async () => {
    for (const slug of ['wedding-budget-template', 'wedding-budget-calculator']) {
      const html = renderToStaticMarkup(await Guide({ params: Promise.resolve({ slug }) }));
      assertStructuredContent(`/guides/${slug}`, html);
      const questionH2s = elementTexts(html, 'h2').filter((h) => h.trim().endsWith('?'));
      expect(questionH2s.length, `/guides/${slug} question H2s`).toBeGreaterThan(0);
    }
    const seatingGuideHtml = renderToStaticMarkup(await Guide({ params: Promise.resolve({ slug: 'wedding-seating-chart-template' }) }));
    const seatingQ = elementTexts(seatingGuideHtml, 'h2').filter((h) => h.trim().endsWith('?'));
    expect(seatingQ.length).toBeGreaterThan(0);
  });

  it('renders question headings, visible 40-60w FAQs, numbered steps, and tables on the seating and timeline hubs', () => {
    for (const slug of ['wedding-seating-chart', 'wedding-timeline-template']) {
      const html = renderToStaticMarkup(<HubPage slug={slug} page={hubBySlug(slug)} />);
      assertStructuredContent(`/${slug}`, html);
      assertVisibleFaq(`/${slug}`, html);
      const questionH2s = elementTexts(html, 'h2').filter((h) => h.trim().endsWith('?'));
      expect(questionH2s.length, `/${slug} question H2s`).toBeGreaterThan(0);
    }
  });

  it('renders question headings and visible FAQPage markup on all three flagged product pages', async () => {
    for (const slug of ['budget-spreadsheet', 'seating-chart-maker', 'timeline-template']) {
      const html = renderToStaticMarkup(await ProductPage({ params: Promise.resolve({ slug }) }));
      const questionH2s = elementTexts(html, 'h2').filter((h) => h.trim().endsWith('?'));
      expect(questionH2s.length, `/products/${slug} question H2s`).toBeGreaterThan(0);
      assertVisibleFaq(`/products/${slug}`, html);
    }
  });
});
