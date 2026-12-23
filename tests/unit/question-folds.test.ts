import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { middleware } from '@/middleware';
import pageRescue from '@/data/seo/page_rescue.json';
import engineLedger from '@/data/search-loop/pages.json';
import consolidationLedger from '@/data/search-loop/consolidation-ledger.json';

// 23 Dec 2026: three question pages that answered the same search as a stronger page were
// folded into it with a 301, after what only they said was moved across.
const VENUE = '/questions/wedding-venue-questions-checklist-pdf';
const YARD = '/questions/backyard-wedding-checklist-printable';
const FOLDS: [string, string][] = [
  ['/questions/wedding-venue-checklist', VENUE],
  ['/questions/wedding-venue-checklist-free', VENUE],
  ['/questions/diy-backyard-wedding-checklist', YARD],
];
const HOST = 'weddingplannerfree.com';
const file = (route: string) => `public${route}.html`;

describe('folded question pages', () => {
  it.each(FOLDS)('%s answers one 301 to the kept page, which is live', (from, into) => {
    for (const path of [from, `${from}/`]) {
      const response = middleware(new NextRequest(`https://${HOST}${path}`, { headers: { host: HOST } }));
      expect(response.status).toBe(301);
      expect(response.headers.get('location')).toBe(`https://${HOST}${into}`);
    }
    expect(existsSync(file(from))).toBe(false);
    expect(existsSync(file(into))).toBe(true);
    expect(into in pageRescue.redirects).toBe(false);
    expect(engineLedger.pages.find((page) => page.route === from)?.status).toBe('merged');
    expect(consolidationLedger.merges.some((merge) => merge.from === from && merge.into === into)).toBe(true);
  });

  it('keeps on the kept pages what only the folded pages said', () => {
    const venue = readFileSync(file(VENUE), 'utf8');
    const yard = readFileSync(file(YARD), 'utf8');
    for (const words of ['cell phone signal', 'The exact time loud music must end.', 'When should I book my wedding venue?']) expect(venue).toContain(words);
    for (const words of ['low tree branches', 'How do I protect my lawn before the wedding?']) expect(yard).toContain(words);
  });

  it('leaves no question page linking to a folded address, or saying the free planner starts with an email', () => {
    const pages = readdirSync('public/questions').filter((name) => name.endsWith('.html'));
    expect(pages.length).toBeGreaterThanOrEqual(20);
    for (const name of pages) {
      const html = readFileSync(`public/questions/${name}`, 'utf8');
      for (const [from] of FOLDS) expect(html, name).not.toContain(`href="${from}"`);
      expect(html, name).not.toContain('free with your email');
    }
    expect(readFileSync('search-loop.config.json', 'utf8')).not.toContain('free with your email');
  });
});
