import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// The engine's own claim gate (not in the package's exports).
// @ts-expect-error untyped engine module
import { siteClaimHits } from '../../node_modules/search-loop/src/gate.mjs';
import { searchLoopPages } from '@/lib/search-loop-pages.mjs';
import pins from '@/data/pinterest/queue.json';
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

// We have no free file: the checklist PDF is $9 (review of 351, 22 Dec 2026).
const PROMISE = /\bfree\b(?:\s+(?!general\b)[\w-]+){0,5}\s+(?:pdf|printable)\b|\bfree printable\b[^.]{0,60}\btimeline\b|\bdownloadable\b/i;
const NO_FILE = [
  'beach-wedding-checklist-pdf', 'destination-wedding-planning-checklist-pdf', 'diy-wedding-planning-checklist-printable',
  'free-printable-wedding-planning-checklist-and-timeline', 'free-wedding-checklist-pdf', 'outdoor-wedding-checklist-pdf',
  'outdoor-wedding-checklist-printable', 'wedding-coordinator-checklist-pdf',
];
const flat = (s: string) => s.replace(/\s+/g, ' ');
const visible = (html: string) => flat(html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<\/(p|h\d|li|title|td|th|a)>/g, ' . ').replace(/<[^>]+>/g, ' '));
const hidden = (html: string) => [...html.matchAll(/<meta content="([^"]*)"|<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1] ?? m[2]).join(' . ');

describe('question pages: no promise of a free file', () => {
  it('no page says it in its text, title, description or structured data', () => {
    for (const file of built) {
      const all = `${visible(page(file))} . ${hidden(page(file))}`;
      expect(all.match(PROMISE)?.[0], file).toBeUndefined();
      expect(siteClaimHits(config, all), file).toEqual([]);
    }
  });

  it('each page searched as a file says there is none here and links the free planner', () => {
    for (const slug of NO_FILE) {
      const html = page(`${slug}.html`);
      expect(visible(html), slug).toContain('no file to download');
      expect(html, slug).toContain('Open the free wedding planner (no account needed)');
    }
    expect(visible(page('wedding-checklist-pdf.html'))).toContain('costs $9');
  });

  it('the generator refuses the promise and keeps the honest sentences', () => {
    for (const bad of ['Free Wedding Checklist PDF', 'Get a free printable checklist', 'a downloadable guide', 'our free download', 'a free printable checklist and timeline']) {
      expect(siteClaimHits(config, bad), bad).not.toEqual([]);
    }
    for (const good of ['The full Wedding Checklist PDF is $9.', 'the free general printable wedding checklist', 'What is free: our free online planner.']) {
      expect(siteClaimHits(config, good), good).toEqual([]);
    }
  });

  it('the directory and the pins never repeat the searched words as a promise', () => {
    for (const p of searchLoopPages(config, ledger)) expect(p.label).not.toMatch(PROMISE);
    for (const pin of pins.questions) expect(flat([pin.headline, pin.title, pin.description].join(' . ')), pin.id).not.toMatch(PROMISE);
    const next = { pages: ['free wedding seating chart pdf', 'free wedding planner'].map((query, i) => ({ status: 'live', route: `/questions/new-${i}`, query, published_at: '2026-12-22' })) };
    expect(searchLoopPages(config, next).map((p) => p.label)).toEqual(['wedding seating chart pdf', 'free wedding planner']);
  });
});
