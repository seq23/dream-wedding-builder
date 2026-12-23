import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { searchLoopPages } from '@/lib/search-loop-pages.mjs';
import config from '@/search-loop.config.json';
import ledger from '@/data/search-loop/pages.json';

// Two promises the question pages made that the site did not keep (review of 349, 22 Dec 2026).
const built = readdirSync('public/questions').filter((f) => f.endsWith('.html'));
const page = (file: string) => readFileSync(`public/questions/${file}`, 'utf8');
const BACKYARD = 'backyard-wedding-checklist-printable';

describe('question pages: what the button and the backyard page promise', () => {
  it('no page, draft or config says the planner asks for an email', () => {
    expect(built.length).toBeGreaterThan(20);
    const drafts = readdirSync('data/search-loop/drafts').map((f) => `data/search-loop/drafts/${f}`);
    for (const file of ['search-loop.config.json', ...drafts, ...built.map((f) => `public/questions/${f}`)]) {
      expect(readFileSync(file, 'utf8'), file).not.toContain('free with your email');
    }
    for (const file of built) expect(page(file), file).toContain('Open the free wedding planner (no account needed)');
  });

  it('the backyard page does not call itself a printable, and links the real one as general', () => {
    const html = page(`${BACKYARD}.html`);
    const promises = [...html.matchAll(/<title>([^<]*)|<h1>([^<]*)|"headline":"([^"]*)"|<meta content="([^"]*)" (?:name|property)="(?:description|og:title|og:description|twitter:title|twitter:description)"/g)]
      .map((m) => m.slice(1).find(Boolean)!);
    expect(promises.length).toBeGreaterThanOrEqual(5);
    for (const promise of promises) expect(promise).not.toMatch(/printable/i);
    expect(html).toContain('This page is not a print-ready file.');
    expect(html).toContain('<a href="/printable-wedding-checklist">free general printable wedding checklist</a>');
  });

  it('nothing on the site links to it by calling it a printable', () => {
    const anchors = built.flatMap((file) => [...page(file).matchAll(new RegExp(`${BACKYARD}">([^<]*)</a>`, 'g'))].map((m) => m[1]));
    expect(anchors.length).toBeGreaterThan(0);
    for (const anchor of anchors) expect(anchor).not.toMatch(/printable/i);
    const listed = searchLoopPages(config, ledger).find((p) => p.route === `/questions/${BACKYARD}`)!;
    expect(listed.label).toBe('backyard wedding checklist');
  });
});
