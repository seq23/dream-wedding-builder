import { existsSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import history from '@/data/search_intelligence/gsc_page_history.json';
import { middleware } from '@/middleware';

// An address Google has already shown must never be moved to a homepage: a homepage
// does not answer the search, and the place is lost with it. 13 Dec 2026 a fold did
// that to /backyard-wedding-planning after reading only one of our five domains.

/** Where a visitor ends up, following every 301/308 the middleware answers. */
function landing(start: string): URL {
  let url = new URL(start);
  for (let hop = 0; hop < 5; hop += 1) {
    const res = middleware(new NextRequest(url, { headers: { host: url.host } }));
    const next = res.headers.get('location');
    if (!next) return url;
    url = new URL(next, url);
  }
  throw new Error(`redirect loop from ${start}`);
}

const ranked = [...new Set(history.rows.map((row) => row.page))].filter((page) => new URL(page).pathname !== '/');

describe('addresses with search history', () => {
  it('reads a history that is not empty', () => {
    expect(ranked.length).toBeGreaterThan(30);
  });

  it('never lands one of them on a homepage', () => {
    const lost = ranked.filter((page) => landing(page).pathname === '/').sort();
    expect(lost).toEqual([]);
  });

  it('sends the old backyard page, from every domain, to the backyard checklist', () => {
    for (const host of ['weddingchecklistpdf.com', 'weddingplannerfree.com']) {
      expect(landing(`https://${host}/backyard-wedding-planning`).href).toBe('https://weddingplannerfree.com/questions/backyard-wedding-checklist-printable');
    }
    expect(existsSync('public/questions/backyard-wedding-checklist-printable.html')).toBe(true);
  });
});
