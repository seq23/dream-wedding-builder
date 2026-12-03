// Guard for the broken section headings found live on 6 November 2026 (after #77):
// statements were forced into "How do I ...?" and rendered as
// "How do I one row per guest, always?" and "How do I use there is still no
// vendor-questions product, ...?". A heading may become a "How do I" question only
// when the authored heading starts with a verb; every hub and guide is rendered and
// checked, so a renderer that bypasses questionHeading fails here.
//
// And the other half (Search Readiness b3, 3 December 2026: 14 of 16 sampled pages on
// the four sites read "no clear question headings"): every H2 a reader sees on a hub,
// guide, planner landing, product page or engine-written /questions/ page is a
// question. A new template label or authored statement that is not one fails here
// until it is phrased as a question or added to lib/question-heading.mjs.
import fs from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: 'weddingplannerfree.com' }) }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('notFound'); }, redirect: () => { throw new Error('redirect'); }, usePathname: () => '/', useRouter: () => ({ push() {} }), useSearchParams: () => new URLSearchParams() }));

import { questionHeading, IMPERATIVE, questionH2s, authorByline } from '@/lib/question-heading.mjs';
import { hubs } from '@/lib/seo';
import { HubPage } from '@/components/seo/HubPage';
import { shippingPages } from '@/lib/authority-registry';
import Guide from '@/app/guides/[slug]/page';
import ProductPage from '@/app/products/[slug]/page';
import { products } from '@/lib/products';
import { plannerLandings } from '@/data/planner-landings';
import { PlannerLandingPage } from '@/components/PlannerLandingPage';

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const h2s = (html: string) => [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)].map((m) => text(m[1]));
const malformed = (h: string) => { const m = /^How do I (\S+)/.exec(h); return !!m && !IMPERATIVE.has(m[1].toLowerCase()) || /^How do I use (use|there|what|where|how|which|\d)\b/i.test(h); };
const notQuestions = (where: string, html: string) => h2s(html).filter((h) => !h.endsWith('?')).map((h) => `${where}: ${h}`);

describe('section headings stay sentences', () => {
  it('turns imperatives into questions and maps statements to their reviewed question', () => {
    expect(questionHeading('Build from venue capacity rules')).toBe('How do I build from venue capacity rules?');
    expect(questionHeading('1. Establish the five controlling facts')).toBe('How do I establish the five controlling facts?');
    expect(questionHeading('How to customize it')).toBe('How do I customize it?');
    expect(questionHeading('Who can take each coordinator job')).toBe('Who can take each coordinator job?');
    expect(questionHeading('One row per guest, always')).toBe('Why does every guest get exactly one row?');
    expect(questionHeading('There is still no vendor-questions product, and the suite does not add one')).toBe('Is there a vendor-questions product?');
    expect(questionHeading('What the book already gave you')).toBe('What did the book already give me?');
    expect(questionHeading('Quick answer')).toBe('What is the quick answer?');
    expect(questionHeading('Which costs change?')).toBe('Which costs change?');
    // An unknown statement keeps its words rather than becoming a broken question.
    expect(questionHeading('Gifts arrive late')).toBe('Gifts arrive late');
    expect(malformed('How do I one row per guest, always?')).toBe(true);
    expect(malformed('How do I use what the book already gave you?')).toBe(true);
  });

  const hubSlugs = Object.keys(hubs);
  it('has hubs, guides, landings and products to render', () => {
    expect(hubSlugs.length).toBeGreaterThan(0); expect(shippingPages.length).toBeGreaterThan(0);
    expect(plannerLandings.length).toBeGreaterThan(0); expect(products.length).toBeGreaterThan(0);
  });

  it('no hub renders a malformed heading, and every hub H2 is a question', () => {
    const bad: string[] = []; const statements: string[] = []; let seen = 0;
    for (const slug of hubSlugs) {
      const html = renderToStaticMarkup(<HubPage slug={slug} page={hubs[slug]} />);
      for (const h of h2s(html)) { seen++; if (malformed(h)) bad.push(`${slug}: ${h}`); }
      statements.push(...notQuestions(slug, html));
    }
    expect(seen).toBeGreaterThan(0);
    expect(bad).toEqual([]);
    expect(statements).toEqual([]);
  });

  it('no guide renders a malformed heading, and every guide H2 is a question', async () => {
    const bad: string[] = []; const statements: string[] = []; let seen = 0;
    for (const page of shippingPages) {
      const html = renderToStaticMarkup(await Guide({ params: Promise.resolve({ slug: page.slug }) }));
      for (const h of h2s(html)) { seen++; if (malformed(h)) bad.push(`${page.slug}: ${h}`); }
      statements.push(...notQuestions(page.slug, html));
    }
    expect(seen).toBeGreaterThan(0);
    expect(bad).toEqual([]);
    expect(statements).toEqual([]);
  });

  it('every planner landing H2 is a question', () => {
    const statements = plannerLandings.flatMap((landing) => notQuestions(landing.slug, renderToStaticMarkup(<PlannerLandingPage landing={landing} />)));
    expect(statements).toEqual([]);
  });

  it('every product page H2 is a question, and the byline sits under the H1', async () => {
    const statements: string[] = [];
    for (const product of products) {
      const html = renderToStaticMarkup(await ProductPage({ params: Promise.resolve({ slug: product.id }) }));
      statements.push(...notQuestions(product.id, html));
      if (product.id !== 'budget-spreadsheet') {
        const h1 = html.indexOf('</h1>'), byline = html.indexOf('rel="author"');
        expect(byline, product.id).toBeGreaterThan(h1);
        expect(byline, product.id).toBeLessThan(html.indexOf('<h2'));
      }
    }
    expect(statements).toEqual([]);
  });

  it('every engine-written /questions/ page H2 is a question and names its author', () => {
    const dir = 'public/questions';
    const statements: string[] = []; const unnamed: string[] = [];
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.html'))) {
      const html = fs.readFileSync(`${dir}/${file}`, 'utf8');
      statements.push(...notQuestions(file, html));
      if (!/<p class="page-dates">By <a [^>]*rel="author"[^>]*>Dream Wedding Builder<\/a>/.test(html)) unnamed.push(file);
    }
    expect(statements).toEqual([]);
    expect(unnamed).toEqual([]);
  });

  it('the normalizer rewrites a fresh engine page the same way', () => {
    const fresh = '<p class="page-dates">Published <time datetime="2026-12-03">3 December 2026</time> · Dream Wedding Builder</p><h2>What the sources say</h2><h2>How to organize your checklist</h2><h2>Related questions</h2>';
    expect(authorByline(questionH2s(fresh), 'Dream Wedding Builder')).toBe('<p class="page-dates">By <a href="https://weddingplannerfree.com/about" rel="author">Dream Wedding Builder</a> · Published <time datetime="2026-12-03">3 December 2026</time></p><h2>What do the sources say?</h2><h2>How do I organize your checklist?</h2><h2>Which related questions should I read next?</h2>');
  });
});
