// Guard: weddingplannerfree.com's Pinterest domain claim and its RSS pin feed
// (owner-approved 16 Oct 2026). The built-site half (meta tag in the rendered <head>,
// every feed URL answering 200) is scripts/validators/validate_pinterest.mjs.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import ownership from '@/data/seo/route_ownership.json';
import { boards, buildPinfeed, queue, releasedVariants } from '@/lib/pinfeed';
import { heldByPause } from '../../lib/pinqueue.mjs';
import pageRescue from '@/data/seo/page_rescue.json';
import budgetRescue from '@/data/seo/budget_rescue.json';
import { searchLoopHost, searchLoopPages } from '../../lib/search-loop-pages.mjs';

const HOST = 'weddingplannerfree.com';
const TOKEN = '0fcfdee391238788157a7120c048a945';

type FeedItem = { title: string; link: string; description: string; pubDate: string; enclosure: Record<string, string> | null; media: Record<string, string> | null };
export function parseFeed(xml: string): { items: FeedItem[] } {
  return JSON.parse(execFileSync('python3', ['-I', 'scripts/pinterest/parse_feed.py'], { input: xml }).toString());
}

async function fetchFeed(path: string, host: string): Promise<Response> {
  const mod = path === '/pinfeed' ? await import('@/app/pinfeed/route') : await import('@/app/pinfeed.xml/route');
  return mod.GET(new Request(`https://${host}${path}`, { headers: { host } }));
}

describe('Pinterest domain claim', () => {
  it('the weddingplannerfree.com homepage declares p:domain_verify', async () => {
    const { metadata } = await import('@/app/page');
    expect((metadata.other as Record<string, string>)['p:domain_verify']).toBe(TOKEN);
  });
});

describe('Pinterest feed /pinfeed.xml', () => {
  it('serves RSS 2.0 with application/rss+xml on both URLs', async () => {
    for (const path of ['/pinfeed.xml', '/pinfeed']) {
      const res = await fetchFeed(path, HOST);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toMatch(/^application\/rss\+xml/);
      expect(parseFeed(await res.text()).items.length).toBeGreaterThanOrEqual(5);
    }
  });

  it('is not published on the sibling hosts', async () => {
    for (const host of Object.keys(ownership.hosts).filter((h) => h !== HOST)) {
      expect((await fetchFeed('/pinfeed.xml', host)).status).toBe(404);
    }
  });

  it('every item links a real page on this host with the utm params, never checkout, with a real 1000x1500 image', async () => {
    const { items } = parseFeed(await (await fetchFeed('/pinfeed.xml', HOST)).text());
    const owned = new Set(ownership.routes.filter((r) => r.host === HOST).map((r) => r.path));
    // Search-loop question pages are real pages on this host too (public/questions/*.html),
    // served from the engine's ledger rather than route_ownership.json.
    const slConfig = JSON.parse(readFileSync('search-loop.config.json', 'utf8'));
    expect(searchLoopHost(slConfig)).toBe(HOST);
    for (const page of searchLoopPages(slConfig, JSON.parse(readFileSync('data/search-loop/pages.json', 'utf8')))) {
      if (existsSync(join(slConfig.output.dir, `${page.route.slice(slConfig.output.url_prefix.length)}.html`))) owned.add(page.route);
    }
    expect(items.length).toBeGreaterThanOrEqual(5);
    for (const item of items) {
      expect(item.title.length, item.title).toBeLessThanOrEqual(100);
      expect(item.description.length, item.title).toBeLessThanOrEqual(500);
      expect(Number.isNaN(Date.parse(item.pubDate)), item.pubDate).toBe(false);
      const link = new URL(item.link);
      expect(link.host).toBe(HOST);
      expect(owned.has(link.pathname), link.pathname).toBe(true);
      expect(link.pathname).not.toMatch(/checkout|order|api|stripe/i);
      // Launch items carry exactly the three pinfeed params; daily-drip items add
      // utm_content=<variant id> for a variant of this very page (tests/unit/pinqueue.test.ts).
      const params = Object.fromEntries(link.searchParams);
      const base = { utm_source: 'pinterest', utm_medium: 'organic', utm_campaign: 'pinfeed' };
      if ('utm_content' in params) {
        const variant = [...queue.variants, ...(queue.questions ?? [])].find((v) => v.id === params.utm_content);
        expect(variant, params.utm_content).toBeDefined();
        // Retired pages point straight at the kept hub; the pin id stays stable.
        const redirects: Record<string, string> = { ...budgetRescue.redirects, ...pageRescue.redirects };
        expect(redirects[variant!.path] ?? variant!.path, params.utm_content).toBe(link.pathname);
        expect(params).toEqual({ ...base, utm_content: params.utm_content });
      } else expect(params).toEqual(base);
      const enc = item.enclosure!;
      expect(item.media?.url).toBe(enc.url);
      const img = new URL(enc.url);
      expect(img.host).toBe(HOST);
      const file = join('public', img.pathname);
      expect(existsSync(file), file).toBe(true);
      expect(Number(enc.length)).toBe(statSync(file).size);
      const meta = await sharp(readFileSync(file)).metadata();
      expect({ w: meta.width, h: meta.height, type: `image/${meta.format}` }).toEqual({ w: 1000, h: 1500, type: enc.type });
    }
  });
});

describe('Pinterest topic board feeds /pinfeed/<board>.xml', () => {
  it('every board after the first answers its own feed on this host only; unknown boards 404', async () => {
    const { GET } = await import('@/app/pinfeed/[board]/route');
    const { boards } = await import('@/lib/pinfeed');
    const call = (segment: string, host = HOST) => GET(new Request(`https://${host}/pinfeed/${segment}`, { headers: { host } }), { params: Promise.resolve({ board: segment }) });
    for (const board of boards.BOARDS.slice(1)) {
      const segment = board.feed.replace('/pinfeed/', '');
      const res = await call(segment);
      expect(res.status, board.slug).toBe(200);
      expect(res.headers.get('content-type')).toMatch(/^application\/rss\+xml/);
      expect(await res.text()).toContain(`href="https://${HOST}${board.feed}"`);
      for (const host of Object.keys(ownership.hosts).filter((h) => h !== HOST)) expect((await call(segment, host)).status).toBe(404);
    }
    expect((await call('nope.xml')).status).toBe(404);
    expect((await call(`${boards.MAIN_BOARD.slug}.xml`)).status).toBe(404);
  });
});

describe('her pause (config.paused_from)', () => {
  const later = new Date('2027-03-01T18:00:00Z');
  const withPause = <T>(from: string, run: () => T): T => {
    const before = queue.config.paused_from;
    queue.config.paused_from = from;
    try { return run(); } finally { queue.config.paused_from = before; }
  };

  it('releases nothing dated on or after that day, on the main feed and every board feed; earlier pins stay', () => {
    const from = '2026-11-20';
    const all = [...queue.variants, ...(queue.questions ?? [])];
    const after = all.filter((v) => v.release_date && v.release_date >= from);
    expect(after.length, 'released pins after the probe day exist, so the pause has something to hold').toBeGreaterThan(10);
    withPause(from, () => {
      for (const board of boards.BOARDS) {
        const released = releasedVariants(later, board);
        expect(released.filter((v) => v.release_date! >= from).map((v) => v.id), board.slug).toEqual([]);
        const xml = buildPinfeed(later, board);
        for (const v of after) expect(xml.includes(`/pin/${v.id}<`), `${board.slug} ${v.id}`).toBe(false);
      }
      const main = releasedVariants(later, boards.MAIN_BOARD);
      expect(main.length).toBeGreaterThan(0);
      expect(buildPinfeed(later, boards.MAIN_BOARD)).toContain(`/pin/${main[0]!.id}<`);
    });
  });

  it('holds every dated pin when the value is not a date', () => {
    withPause('23 Dec 2026', () => expect(releasedVariants(later, boards.MAIN_BOARD)).toEqual([]));
  });

  it('no committed pin carries a date on or after it, so taking the setting out releases no backlog', () => {
    const all = [...queue.variants, ...(queue.questions ?? [])];
    expect(all.filter((v) => heldByPause(queue.config, v.release_date)).map((v) => v.id)).toEqual([]);
  });
});
