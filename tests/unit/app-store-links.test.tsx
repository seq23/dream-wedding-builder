import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import config from '@/config/app-stores.json';
import { listedStores, storeTarget } from '@/lib/app-stores';
import { GET } from '@/app/go/[store]/route';
import { middleware } from '@/middleware';
import { StoreBadges, storeTrademarkLine } from '@/components/StoreBadges';
import { FullPlanCard } from '@/components/FullPlanCard';
import AppPage, { metadata } from '@/app/app/page';
import { checkStoreLinks, verdict } from '@/scripts/validate/store-links.mjs';
import searchLoop from '@/search-loop.config.json';
import { FULL_PLAN_PRICE_USD } from '@/lib/app-price';
import { readdirSync, readFileSync } from 'node:fs';

let currentPath = '/';
vi.mock('next/navigation', () => ({ usePathname: () => currentPath }));
const { AppShell } = await import('@/components/AppShell');

const PLAY = config.stores['google-play'];
const APPLE = config.stores['app-store'];
const call = (store: string, host = 'weddingplannerfree.com') => GET(new Request(`https://${host}/go/${store}`, { headers: { host } }), { params: Promise.resolve({ store }) });
const storeHrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).filter((h) => /apps\.apple\.com|play\.google\.com/.test(h));

describe('which stores are shown', () => {
  it('both listed: App Store first (Apple asks for it), both badges the same height', () => {
    const stores = listedStores();
    expect(stores.map((s) => s.id)).toEqual(['app-store', 'google-play']);
    expect(new Set(stores.map((s) => s.height)).size).toBe(1);
    expect(stores[0].height).toBeGreaterThanOrEqual(40);
  });
  it('a store not listed is hidden, and anything but listed === true counts as not listed', () => {
    const hidden = { ...config.stores, 'app-store': { ...APPLE, listed: false } };
    expect(listedStores(hidden).map((s) => s.id)).toEqual(['google-play']);
    expect(listedStores({ ...config.stores, 'app-store': { ...APPLE, listed: 'true' } }).map((s) => s.id)).toEqual(['google-play']);
    expect(listedStores({ ...config.stores, 'app-store': { ...APPLE, url: 'http://apps.apple.com/x' } }).map((s) => s.id)).toEqual(['google-play']);
    expect(storeTarget('app-store', hidden)).toBeNull();
  });
});

describe('/go/<store>', () => {
  it('redirects each listed store to its configured listing, uncached so every tap is counted', async () => {
    for (const [id, store] of [['google-play', PLAY], ['app-store', APPLE]] as const) {
      const res = await call(id);
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe(store.url);
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
  });
  it('an unknown store answers 404, never a redirect', async () => {
    const res = await call('windows-store');
    expect(res.status).toBe(404);
    expect(res.headers.get('location')).toBeNull();
  });
  it('the middleware leaves /go/ alone on every host (no route owns it), so a tap never hops to the main site first', () => {
    for (const host of ['weddingplannerfree.com', 'weddingbudgetspreadsheet.com', 'weddingtimelinetemplate.com', 'weddingseatingchartmaker.com']) {
      const res = middleware(new NextRequest(`https://${host}/go/google-play`, { headers: { host } }));
      expect(res.headers.get('location'), host).toBeNull();
    }
  });
});

describe('the badges', () => {
  it('link only through /go/, with the official alt text', () => {
    const html = renderToStaticMarkup(<StoreBadges />);
    expect(html).toContain('href="/go/app-store"');
    expect(html).toContain('href="/go/google-play"');
    expect(storeHrefs(html)).toEqual([]);
    expect(html).toContain('alt="Download on the App Store"');
    expect(html).toContain('alt="Get it on Google Play"');
  });
  it('carry both trademark credits while both stores are listed', () => {
    expect(storeTrademarkLine()).toMatch(/Apple Inc\./);
    expect(storeTrademarkLine()).toMatch(/Google LLC/);
  });
  it('are in the footer of every host, with the trademark line and a link to /app', () => {
    for (const host of ['weddingplannerfree.com', 'weddingbudgetspreadsheet.com', 'weddingtimelinetemplate.com', 'weddingseatingchartmaker.com']) {
      const html = renderToStaticMarkup(<AppShell siteHost={host}><p>page</p></AppShell>);
      expect(html, host).toContain('data-testid="footer-store-badges"');
      expect(html, host).toContain('href="/go/google-play"');
      expect(html, host).toContain('href="https://weddingplannerfree.com/app"');
      expect(html, host).toContain('Google LLC');
      expect(storeHrefs(html), host).toEqual([]);
    }
  });
  it('step aside on /app, which has its own badges (Apple: one App Store badge per layout)', () => {
    currentPath = '/app';
    const html = renderToStaticMarkup(<AppShell siteHost="weddingplannerfree.com"><AppPage /></AppShell>);
    currentPath = '/';
    expect(html).not.toContain('data-testid="footer-app"');
    expect(html.match(/href="\/go\/app-store"/g)?.length).toBe(1);
    expect(html).toContain('data-testid="app-trademarks"');
    expect(html).not.toContain('data-testid="planner-banner"');
  });
  it('end the free plan card with "Get the full plan in the app", a link to /app and no second badge', () => {
    const html = renderToStaticMarkup(<FullPlanCard />);
    expect(html).toContain('Get the full plan in the app');
    expect(html).toContain('href="https://weddingplannerfree.com/app"');
    expect(html).not.toContain('/go/app-store');
  });
});

// Until 25 Dec 2026 the banner on every page said "No account, no app", and a question page said there was none.
describe('no page says there is no app while the stores have it', () => {
  const DENIES = /\bno app\b|not an app\b|(?:does not|doesn.t) have an app|not (?:in|on|found in) (?:the )?(?:App Store|Google Play)/i;
  it('in the banner every page carries, the landing pages and the planner', () => {
    expect(listedStores().length).toBeGreaterThan(0);
    const shell = renderToStaticMarkup(<AppShell siteHost="weddingplannerfree.com"><p>page</p></AppShell>);
    expect(shell).toContain('data-testid="planner-banner"');
    expect(shell).not.toMatch(DENIES);
    for (const file of ['components/PlannerLandingPage.tsx', 'app/free-wedding-planner/page.tsx']) expect(readFileSync(file, 'utf8'), file).not.toMatch(DENIES);
  });
  it('in any question page', () => {
    const pages = readdirSync('public/questions').filter((f) => f.endsWith('.html'));
    expect(pages.length).toBeGreaterThan(20);
    expect(pages.filter((f) => DENIES.test(readFileSync(`public/questions/${f}`, 'utf8')))).toEqual([]);
  });
});

describe('weddingplannerfree.com/app', () => {
  it('shows the badges through /go/ and fits the title and description limits', () => {
    const html = renderToStaticMarkup(<AppPage />);
    expect(html).toContain('data-testid="app-store-badges"');
    expect(html).not.toContain('data-testid="app-no-store"');
    expect(storeHrefs(html)).toEqual([]);
    const title = String(metadata.title && typeof metadata.title === 'object' && 'absolute' in metadata.title ? metadata.title.absolute : metadata.title);
    expect(title.length).toBeGreaterThanOrEqual(30);
    expect(title.length).toBeLessThanOrEqual(65);
    expect(String(metadata.description).length).toBeGreaterThanOrEqual(120);
    expect(String(metadata.description).length).toBeLessThanOrEqual(160);
  });
  it('identifies the phone app by its listed store names and official URLs', () => {
    const html = renderToStaticMarkup(<AppPage />);
    const nodes = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    const app = nodes.find((node) => node['@type'] === 'MobileApplication');
    expect(app).toBeDefined();
    expect(app.alternateName).toEqual(['Dream Wedding', APPLE.listing_name, PLAY.listing_name]);
    expect(app.sameAs).toEqual([APPLE.url, PLAY.url]);
    expect(app.installUrl).toEqual(app.sameAs);
    expect(html).toContain(APPLE.listing_name);
    expect(html).toContain('Dream Wedding Planner &amp; Budget');
  });
  it('never claims partner sharing, which is not switched on in the app', () => {
    expect(renderToStaticMarkup(<AppPage />)).not.toMatch(/partner|second phone|two phones/i);
  });
});

// The CI check (scripts/validate/store-links.mjs) against fake store answers.
type Answer = { status: number; body?: string; finalUrl?: string } | Error;
function fakeFetch(answers: Record<string, Answer>) {
  return (async (url: string) => {
    const key = Object.keys(answers).find((k) => url.includes(k));
    const a = key ? answers[key] : { status: 404 };
    if (a instanceof Error) throw a;
    const res = new Response(a.body ?? '', { status: a.status });
    if (a.finalUrl) Object.defineProperty(res, 'url', { value: a.finalUrl });
    return res;
  }) as unknown as typeof fetch;
}
const lookup = (results: unknown[]) => JSON.stringify({ resultCount: results.length, results });
const good: Record<string, Answer> = {
  'play.google.com': { status: 200, body: `<html>${PLAY.package_id}</html>` },
  'apps.apple.com': { status: 200, body: '<html></html>' },
  'itunes.apple.com/lookup': { status: 200, body: lookup([{ trackId: Number(APPLE.app_id), bundleId: APPLE.bundle_id }]) }
};

describe('the store link check', () => {
  it('passes when every listed store answers with the right app', async () => {
    const r = await checkStoreLinks(config, fakeFetch(good));
    expect(r.checked).toEqual(['google-play', 'app-store']);
    expect(verdict(r).ok).toBe(true);
  });
  it('fails a Play listing that answers 404', async () => {
    const r = await checkStoreLinks(config, fakeFetch({ ...good, 'play.google.com': { status: 404, body: `not found: ${PLAY.package_id}` } }));
    expect(verdict(r).ok).toBe(false);
    expect(r.failures.map((f) => f.store)).toEqual(['google-play']);
  });
  it('fails an App Store app the lookup no longer returns (the page itself still answers 200)', async () => {
    const r = await checkStoreLinks(config, fakeFetch({ ...good, 'itunes.apple.com/lookup': { status: 200, body: lookup([]) } }));
    expect(r.failures.map((f) => f.store)).toEqual(['app-store']);
  });
  it('fails a store URL that points at another app', async () => {
    const wrongPlay = { ...config, stores: { ...config.stores, 'google-play': { ...PLAY, url: 'https://play.google.com/store/apps/details?id=com.xogrp.planner' } } };
    expect((await checkStoreLinks(wrongPlay, fakeFetch(good))).failures.map((f) => f.store)).toEqual(['google-play']);
    const wrongBundle = fakeFetch({ ...good, 'itunes.apple.com/lookup': { status: 200, body: lookup([{ trackId: Number(APPLE.app_id), bundleId: 'com.other.app' }]) } });
    expect((await checkStoreLinks(config, wrongBundle)).failures.map((f) => f.store)).toEqual(['app-store']);
  });
  it('fails an App Store URL that Apple redirects to another slug (a redirect chain behind /go/app-store)', async () => {
    const r = await checkStoreLinks(config, fakeFetch({ ...good, 'apps.apple.com': { status: 200, body: '<html></html>', finalUrl: APPLE.url.replace('dream-wedding-checklist', 'renamed-app') } }));
    expect(r.failures.map((f) => f.store)).toEqual(['app-store']);
    expect(r.failures[0].problems.join(' ')).toMatch(/redirects to/);
  });
  it('a network failure is a failure, never a pass', async () => {
    const r = await checkStoreLinks(config, fakeFetch({ ...good, 'itunes.apple.com/lookup': new Error('ECONNRESET') }));
    expect(verdict(r).ok).toBe(false);
  });
  it('a hidden App Store is skipped, not failed', async () => {
    const hidden = { ...config, stores: { ...config.stores, 'app-store': { ...APPLE, listed: false } } };
    const r = await checkStoreLinks(hidden, fakeFetch({ 'play.google.com': good['play.google.com'] }));
    expect(r.hidden).toEqual(['app-store']);
    expect(verdict(r).ok).toBe(true);
  });
  it('zero stores checked fails (Rule 0)', async () => {
    const none = { ...config, stores: { 'google-play': { ...PLAY, listed: false }, 'app-store': { ...APPLE, listed: false } } };
    const v = verdict(await checkStoreLinks(none, fakeFetch(good)));
    expect(v.ok).toBe(false);
    expect(v.line).toContain('NO_STORE_LINKS_CHECKED');
  });
});

// The daily page writer repeats search-loop.config.json word for word, and assistants repeat
// the pages. Until 25 Dec 2026 it said there was no app while both stores had it.
describe('the page writer is told the stores the way config/app-stores.json has them', () => {
  const NAMES = { 'app-store': 'the App Store (iPhone)', 'google-play': 'Google Play (Android)' } as const;
  const { facts, lacks } = searchLoop.product;
  const where = listedStores().map((store) => NAMES[store.id]).join(' and ');
  const HOW = 'change product.facts and product.lacks in search-loop.config.json to match config/app-stores.json, then correct the pages in public/questions and data/search-loop/drafts that say otherwise';

  it('the fact naming the stores is exactly the listed ones', () => {
    const said = facts.filter((line) => line.startsWith('Dream Wedding has a phone app on '));
    expect(said, HOW).toEqual(where ? [`Dream Wedding has a phone app on ${where}.`] : []);
  });
  it('no lacks line denies a listed store, and the app price is the one the app charges', () => {
    for (const store of listedStores()) {
      const name = store.id === 'app-store' ? /App Store|iPhone|iOS/i : /Google Play|Android/i;
      expect(lacks.filter((line) => name.test(line)), HOW).toEqual([]);
    }
    if (where) expect(facts.join('\n'), HOW).toContain(`full plan is $${FULL_PLAN_PRICE_USD} once per wedding`);
  });
});
