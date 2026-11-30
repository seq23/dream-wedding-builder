// 30 Nov 2026 post-deploy live check: weddingchecklistpdf.com/questions/free-wedding-checklist-pdf
// answered 200 instead of ONE 301 to weddingplannerfree.com. Question pages are static
// files (public/questions/<slug>.html) and Cloudflare served them before the Worker, so
// middleware's host rules never ran; the Kindle alias, the Builder domains and www. did the same.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';

const PAGE = '/questions/free-wedding-checklist-pdf';
const NEW = 'https://weddingplannerfree.com';
const ask = (host: string, path: string) => middleware(new NextRequest(`https://${host}${path}`, { headers: { host } }));

describe('wrangler.jsonc sends question pages through middleware', () => {
  const wrangler = fs.readFileSync('wrangler.jsonc', 'utf8');
  it('runs the Worker first for /questions/*', () => expect(wrangler).toMatch(/"run_worker_first":\s*\[\s*"\/questions\/\*"\s*\]/));
  // OpenNext refuses run_worker_first otherwise (ensureAssetsConfig): with auto html
  // handling a file could be reached without middleware running.
  it('uses the asset handling OpenNext requires for it', () => {
    expect(wrangler).toMatch(/"html_handling":\s*"none"/);
    expect(wrangler).toMatch(/"not_found_handling":\s*"none"/);
  });
  it('every static HTML page under public/ is a question page (covered by the pattern)', () => {
    const html = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? html(`${dir}/${e.name}`) : e.name.endsWith('.html') ? [`${dir}/${e.name}`] : []);
    const pages = html('public').filter((f) => !/^public\/google[0-9a-f]+\.html$/.test(f));
    expect(pages.length).toBeGreaterThan(0);
    for (const f of pages) expect(f).toMatch(/^public\/questions\/[^/.]+\.html$/);
  });
});

describe('a question page on a host that does not publish it: ONE 301, same path, query kept', () => {
  for (const host of ['weddingchecklistpdf.com', 'www.weddingchecklistpdf.com', 'weddingpdfchecklist.com', 'aiweddingplannerfree.com', 'weddingbudgetspreadsheet.com']) {
    it(host, () => {
      const res = ask(host, `${PAGE}?utm_source=x&a=1`);
      expect(res.status).toBe(301);
      expect(res.headers.get('location')).toBe(`${NEW}${PAGE}?utm_source=x&a=1`);
    });
  }
  it('a typed .html on the old host goes straight to the clean URL', () => {
    const res = ask('weddingchecklistpdf.com', `${PAGE}.html`);
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe(`${NEW}${PAGE}`);
  });
  it('/api/ still answers on the old host (no redirect)', () => {
    const res = ask('weddingchecklistpdf.com', '/api/order-status');
    expect(res.status).toBe(200);
    expect(res.headers.get('location')).toBeNull();
  });
});

describe('the main site serves the file at the published URL', () => {
  it('/questions/<slug> is rewritten to its .html file', () => {
    const res = ask('weddingplannerfree.com', `${PAGE}?a=1`);
    expect(res.headers.get('location')).toBeNull();
    expect(new URL(res.headers.get('x-middleware-rewrite')!).pathname).toBe(`${PAGE}.html`);
  });
  it('a typed .html answers one 301 to the clean URL', () => {
    const res = ask('weddingplannerfree.com', `${PAGE}.html`);
    expect(res.status).toBe(301);
    expect(new URL(res.headers.get('location')!).pathname).toBe(PAGE);
  });
  it('the /questions index (a Next route) is not rewritten', () => expect(ask('weddingplannerfree.com', '/questions').headers.get('x-middleware-rewrite')).toBeNull());
  it('a retired question page keeps its one-hop 301 to the page that replaced it', () => {
    const res = ask('weddingchecklistpdf.com', '/questions/free-wedding-planner-pdf');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe(`${NEW}/free-wedding-planner`);
  });
  it('a preview host serves the file too (noindex)', () => {
    const res = ask('dream-wedding-builder.seq.workers.dev', PAGE);
    expect(new URL(res.headers.get('x-middleware-rewrite')!).pathname).toBe(`${PAGE}.html`);
    expect(res.headers.get('x-robots-tag')).toContain('noindex');
  });
});
