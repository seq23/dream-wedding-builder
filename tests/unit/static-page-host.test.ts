import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cfVisitorScheme, staticPageRedirect } from '@/lib/static-page-host';

// 30 Nov 2026: weddingchecklistpdf.com/questions/free-wedding-checklist-pdf answered 200
// (a static file served before the Worker) instead of one 301 to the new main site.
const PAGE = '/questions/free-wedding-checklist-pdf';
const NEW = 'https://weddingplannerfree.com';

describe('question pages on hosts that do not publish them', () => {
  for (const host of ['weddingchecklistpdf.com', 'www.weddingchecklistpdf.com', 'weddingpdfchecklist.com', 'aiweddingplannerfree.com', 'weddingplanningtimeline.com', 'weddingbudgetspreadsheet.com', 'www.weddingplannerfree.com']) {
    it(`${host} answers one 301 to the same page on the main site, query kept`, () =>
      expect(staticPageRedirect(host, PAGE, '?utm_source=x&a=1', 'https')).toBe(`${NEW}${PAGE}?utm_source=x&a=1`));
  }
  it('drops a trailing slash and a typed .html so there is no second hop', () => {
    expect(staticPageRedirect('weddingchecklistpdf.com', `${PAGE}/`, '', 'https')).toBe(`${NEW}${PAGE}`);
    expect(staticPageRedirect('weddingchecklistpdf.com', `${PAGE}.html`, '', 'https')).toBe(`${NEW}${PAGE}`);
    expect(staticPageRedirect('weddingchecklistpdf.com', '/questions/', '', 'https')).toBe(`${NEW}/questions`);
  });
  it('tolerates a port on the host header', () => expect(staticPageRedirect('weddingchecklistpdf.com:443', PAGE, '', null)).toBe(`${NEW}${PAGE}`));
  it('sends plain http on the main site to https', () => expect(staticPageRedirect('weddingplannerfree.com', PAGE, '', 'http')).toBe(`${NEW}${PAGE}`));
});

describe('what it leaves alone', () => {
  it('the main site over https serves the file', () => expect(staticPageRedirect('weddingplannerfree.com', PAGE, '', 'https')).toBeNull());
  it('previews and unknown hosts serve the file', () => {
    expect(staticPageRedirect('dream-wedding-builder.seq.workers.dev', PAGE, '', 'https')).toBeNull();
    expect(staticPageRedirect('localhost:8787', PAGE, '', null)).toBeNull();
  });
  it('a retired question page is left to its own one-hop 301 in middleware', () =>
    expect(staticPageRedirect('weddingchecklistpdf.com', '/questions/free-wedding-planner-pdf', '', 'https')).toBeNull());
  it('paths outside /questions/ (the old host keeps /api/)', () => {
    expect(staticPageRedirect('weddingchecklistpdf.com', '/api/order-status', '', 'https')).toBeNull();
    expect(staticPageRedirect('weddingchecklistpdf.com', '/questions', '', 'https')).toBeNull();
  });
  it('reads the visitor scheme from cf-visitor only', () => {
    expect(cfVisitorScheme(new Request('https://x/', { headers: { 'cf-visitor': '{"scheme":"http"}' } }))).toBe('http');
    expect(cfVisitorScheme(new Request('https://x/', { headers: { 'cf-visitor': 'nope' } }))).toBeNull();
    expect(cfVisitorScheme(new Request('https://x/'))).toBeNull();
  });
});

describe('the Worker sees every static question page before the file is served', () => {
  const wrangler = readFileSync('wrangler.jsonc', 'utf8');
  it('wrangler.jsonc runs the Worker first for /questions/*', () => expect(wrangler).toMatch(/"run_worker_first":\s*\[[^\]]*"\/questions\/\*"/));
  it('every HTML file under public/ is a question page (no other static page escapes the host rules)', () => {
    const html = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? html(`${dir}/${e.name}`) : e.name.endsWith('.html') ? [`${dir}/${e.name}`] : []);
    const pages = html('public').filter((f) => !/^public\/google[0-9a-f]+\.html$/.test(f));
    expect(pages.length).toBeGreaterThan(0);
    for (const f of pages) expect(f.startsWith('public/questions/')).toBe(true);
  });
  it('worker.ts answers the redirect before the app or the file', () => {
    const worker = readFileSync('worker.ts', 'utf8');
    expect(worker.indexOf('staticPageRedirect(')).toBeGreaterThan(-1);
    expect(worker.indexOf('staticPageRedirect(')).toBeLessThan(worker.indexOf('serveWithEdgeCache(request'));
  });
});
