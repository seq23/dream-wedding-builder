import rescue from '@/data/seo/page_rescue.json';
import { hrefFrom } from '@/lib/site-config';
// Guard: the Pinterest daily drip (owner-approved 16 Oct 2026). data/pinterest/queue.json
// holds dated pin variants; lib/pinfeed.ts shows the six launch items plus every
// variant due by today in America/Chicago, decided at request time on the Worker.
// scripts/pinterest/pin_queue.mjs refills and dates the queue weekly
// (.github/workflows/pinterest-drip.yml).
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import ownership from '@/data/seo/route_ownership.json';
import rawQueue from '@/data/pinterest/queue.json';
import retiredFixture from '../fixtures/pinterest/retired_pins.json';
import { boards, buildPinfeed, pinItems } from '@/lib/pinfeed';
import { addDays, applyFallback, applyPause, chicagoDate, decidePace, dedupePageArt, dueVariants, needsRefill, pageSlug, planRefill, questionSlots, scheduleVariants, spreadViolations, SPREAD, type PinQueue, type PinVariant } from '@/lib/pinqueue.mjs';
import { anglesFor, derivedAngles, eligiblePaths, guideFacts, metaDescription, pageSource, questionPin } from '../../scripts/pinterest/pin_sources.mjs';
import { searchLoopPages } from '../../lib/search-loop-pages.mjs';
import { BRAND, LAYOUTS, LEGACY_LAYOUTS, LEGACY_PALETTES, PALETTES } from '../../scripts/pinterest/render_pin.mjs';
import angles from '@/data/pinterest/angles.json';
import topicArt from '@/data/pinterest/topic_art.json';
const topicArtPages = topicArt.pages as Record<string, unknown>;
import { auditQueue, copyIssue, gateQueue, isFrozen, layoutIssue, photoIssue, salesIssue } from '../../scripts/pinterest/quality.mjs';

const HOST = 'weddingplannerfree.com';
const queue = rawQueue as PinQueue;
const clone = (): PinQueue => JSON.parse(JSON.stringify(rawQueue));
const owned = new Set([...ownership.routes.filter(r => r.host === HOST).map(r => r.path), ...Object.keys(rescue.redirects).filter(path => ownership.routes.some(r => r.host === HOST && r.path === rescue.redirects[path as keyof typeof rescue.redirects]))]);
const launchPaths = pinItems.map((i) => i.path);
const dated = queue.variants.filter((v) => v.release_date) as Array<PinVariant & { release_date: string }>;
// Every pin of the queue: scheduled variants plus pins drawn and awaiting her approval.
const stock = [...queue.variants, ...(queue.pending ?? [])];

type FeedItem = { title: string; link: string; description: string; pubDate: string; enclosure: Record<string, string> | null; media: Record<string, string> | null };
const parseFeed = (xml: string): { items: FeedItem[] } => JSON.parse(execFileSync('python3', ['-I', 'scripts/pinterest/parse_feed.py'], { input: xml }).toString());
// Every board's feed together: each pin is published from exactly one of them.
const feedAt = (iso: string): FeedItem[] => {
  const feeds = boards.BOARDS.map(b => buildPinfeed(new Date(iso), b));
  const parsed = JSON.parse(execFileSync('python3', ['-I', 'scripts/pinterest/parse_feed.py', '--batch'], { input: JSON.stringify(feeds) }).toString()) as Array<{ items: FeedItem[] }>;
  expect(parsed.length).toBe(boards.BOARDS.length);
  return parsed.flatMap(feed => feed.items);
};
const PACE_SINCE = queue.config.pace!.since;

/** Every violation of "never the same page on consecutive days, at most pins_per_day a day". */
function scheduleViolations(variants: Array<{ path: string; release_date: string | null }>, pinsPerDay: number): string[] {
  const byDay = new Map<string, string[]>();
  for (const v of variants) if (v.release_date) byDay.set(v.release_date, [...(byDay.get(v.release_date) ?? []), v.path]);
  const problems: string[] = [];
  for (const [day, paths] of byDay) {
    if (paths.length > pinsPerDay) problems.push(`${day}: ${paths.length} pins, pins_per_day is ${pinsPerDay}`);
    if (new Set(paths).size !== paths.length) problems.push(`${day}: one page twice`);
    for (const p of byDay.get(addDays(day, -1)) ?? []) if (paths.includes(p)) problems.push(`${p} on ${addDays(day, -1)} and ${day}`);
  }
  return problems;
}

describe('pin queue schema', () => {
  it('has one release-rate value, 3 a day from 1 Nov 2026 (1 a day before), and the drip starts 17 Oct 2026', () => {
    expect(queue.config.pins_per_day).toBe(3);
    expect(PACE_SINCE).toBe('2026-11-01');
    expect(queue.config.drip_start).toBe('2026-10-17');
    expect(queue.config.timezone).toBe('America/Chicago');
    expect(queue.config.refill_threshold).toBe(42); // two weeks at 3 a day
    expect(queue.config.max_feed_items).toBe(50);
  });

  it('every page the site serves for the drip is queued, not only recorded (the 16 Oct seed queued 6 of 30)', () => {
    const queued = new Set(queue.pages.map((p) => p.path));
    for (const path of eligiblePaths()) expect(queued.has(path), path).toBe(true);
    for (const path of eligiblePaths()) expect(stock.some((v) => v.path === path), path).toBe(true);
  });

  it('a product page with no topic art mapped never joins the drip, so a new product page cannot turn the daily run red', () => {
    const mapped = Object.keys(topicArtPages);
    const paths = eligiblePaths();
    expect(paths.some((p) => p.startsWith('/products/'))).toBe(true);
    for (const path of paths.filter((p) => p.startsWith('/products/'))) expect(mapped, path).toContain(path);
  });

  it('the six new guides and three new packs (18 Dec 2026) are in the drip, each with two pins', () => {
    // Their "first pin by 25 Dec" promise ended with her pause of 23 Dec 2026: held pins carry
    // no date, and after the pause they are dated from whenever it lifts.
    const added = ['/day-of-coordinator', '/wedding-mc-script', '/wedding-alcohol-calculator', '/wedding-vendor-tipping-guide', '/wedding-contract-checklist', '/name-change-after-marriage', '/products/day-of-handoff-pack', '/products/contract-red-flag-pack', '/products/closeout-kit'];
    expect(eligiblePaths()).toEqual(expect.arrayContaining(added));
    for (const path of added) {
      const mine = stock.filter((v) => v.path === path);
      expect(mine.length, path).toBeGreaterThanOrEqual(2);
    }
  });

  it('the six tradition pages (18 Dec 2026) are in the drip, each with two pins that open with a search phrase', () => {
    const added = ['/catholic-wedding-planning-checklist', '/jewish-wedding-planning-checklist', '/hindu-wedding-timeline-and-checklist', '/nikah-wedding-planning-checklist', '/mexican-wedding-traditions-checklist', '/chinese-tea-ceremony-wedding-checklist'];
    expect(eligiblePaths()).toEqual(expect.arrayContaining(added));
    for (const path of added) {
      const mine = stock.filter((v) => v.path === path);
      expect(mine.length, path).toBeGreaterThanOrEqual(2);
      for (const v of mine) expect(copyIssue(v), `${path} ${v.id}`).toBeNull();
    }
  });

  it('queues 6-8 variants for every launch page and at least 20 dated variants in all', () => {
    expect(dated.length).toBeGreaterThanOrEqual(20);
    for (const path of launchPaths) {
      const n = stock.filter((v) => v.path === path).length;
      expect(n, path).toBeGreaterThanOrEqual(6);
      if (stock.every((v) => v.seq <= 42)) expect(n, path).toBeLessThanOrEqual(8);
    }
  });

  it('every variant is complete, distinct and truthful to its page', () => {
    const ids = new Set<string>();
    const designs = new Map<string, Set<string>>();
    for (const v of stock) {
      expect(ids.has(v.id), v.id).toBe(false);
      ids.add(v.id);
      expect(v.id).toMatch(new RegExp(`^${pageSlug(v.path)}-\\d{2,}$`));
      expect(owned.has(v.path), v.path).toBe(true);
      expect(queue.pages.some((p) => p.path === v.path), v.path).toBe(true);
      for (const field of ['eyebrow', 'headline', 'subline', 'title', 'description'] as const) expect(v[field].trim().length, `${v.id}.${field}`).toBeGreaterThan(0);
      expect(v.title.length, v.id).toBeLessThanOrEqual(100);
      expect(v.description.length, v.id).toBeLessThanOrEqual(500);
      // Pins published before the 6 Nov 2026 re-queue keep the old renderer's names; every
      // pin not yet released is drawn by the brand renderer.
      const released = v.release_date !== null && v.release_date <= chicagoDate();
      // Released pins and the dw-v2 pins she approved as drawn keep their old design names.
      const asDrawn = released || isFrozen(v, queue.config);
      expect(asDrawn ? [...LAYOUTS, ...LEGACY_LAYOUTS] : LAYOUTS, v.id).toContain(v.layout);
      expect(asDrawn ? [...Object.keys(PALETTES), ...LEGACY_PALETTES] : Object.keys(PALETTES), v.id).toContain(v.palette);
      expect(existsSync(join('public', v.art)), v.art).toBe(true);
      expect(v.release_date === null || /^\d{4}-\d{2}-\d{2}$/.test(v.release_date)).toBe(true);
      if (v.release_date) expect(v.release_date >= queue.config.drip_start, v.id).toBe(true);
      // No prices (they can drift from the live price) and no number the page does not state.
      const copy = [v.eyebrow, v.headline, v.subline, v.title, v.description].join(' ');
      expect(copy, v.id).not.toMatch(/\$|€|£/);
      const source = pageSource(v.path);
      expect(source, v.path).not.toBeNull();
      for (const n of copy.match(/\d+/g) ?? []) expect(source!.text, `${v.id}: "${n}" is not on ${v.path}`).toMatch(new RegExp(`(^|\\D)${n}(\\D|$)`));
      const key = `${v.headline}|${v.subline}`.toLowerCase();
      const seen = designs.get(v.path) ?? new Set();
      expect(seen.has(key), `${v.id} repeats a headline on ${v.path}`).toBe(false);
      designs.set(v.path, seen.add(key));
    }
  });

  it('consecutive variants of one page never share a layout or a palette', () => {
    for (const page of queue.pages) {
      const vs = stock.filter((v) => v.path === page.path).sort((a, b) => a.seq - b.seq);
      for (let i = 1; i < vs.length; i += 1) {
        expect(vs[i].layout, vs[i].id).not.toBe(vs[i - 1].layout);
        expect(vs[i].palette, vs[i].id).not.toBe(vs[i - 1].palette);
      }
    }
  });

  it('every image exists at 1000x1500 and its declared length is its byte size', async () => {
    for (const v of stock) {
      expect(v.image, v.id).toBeTruthy();
      const file = join('public', v.image!.path);
      expect(existsSync(file), file).toBe(true);
      expect(v.image!.length, file).toBe(statSync(file).size);
      const meta = await sharp(readFileSync(file)).metadata();
      expect({ w: meta.width, h: meta.height, type: `image/${meta.format}` }, file).toEqual({ w: 1000, h: 1500, type: v.image!.type });
    }
  });
});

describe('pin quality gate (her call 6 Nov 2026: "approve all, make them good"; the 6 Nov Pinterest assessment)', () => {
  // Every pin not yet released, and every pin awaiting her approval, must look different
  // from the account's recent pins (dHash), show a licensed topic photo (never a product
  // screenshot), carry no sales words, lead with the page's search phrase in at most 7
  // words, fill >= 60% of the pin with the photo under one band branded "Dream Wedding"
  // (the account's name since 4 Dec 2026), read at a 236px thumbnail, and keep the spread rule. Pins she approved as drawn
  // (dw-v2) post as they are.
  // The pins the gate must judge: every unposted pin (scheduled, undated or awaiting her
  // approval) of a generation that is not frozen. Before her yes they sit in pending;
  // after it they are dated in variants. Either way there must be some.
  const unposted = (q: PinQueue) => [...q.variants, ...(q.questions ?? []), ...(q.pending ?? [])].filter((v) => !(v.release_date && v.release_date <= chicagoDate()));
  const gated = unposted(queue).filter((v) => !isFrozen(v, queue.config));
  // The retired old-style pins (the frames drawn before the 6 Nov re-queue and the dw-v2
  // frames), frozen as a fixture so the check never depends on what the live queue holds.
  const retired = (retiredFixture as { pins: PinVariant[] }).pins;

  it('every queued, unposted pin passes the gate, and the gate refuses every retired old-style pin', async () => {
    // The daily drip tops the stock up to refill_threshold; between two drips one day's pins
    // post (GitHub runs the 07:20 CT drip hours late, so CI often reads the queue the day after
    // the last refill). A missed drip day still goes red here.
    expect(unposted(queue).length).toBeGreaterThanOrEqual(queue.config.refill_threshold - queue.config.pins_per_day);
    expect(gated.length).toBeGreaterThan(0);
    expect(gated.filter((v) => v.generation === queue.config.generation).length).toBeGreaterThan(0);
    // Pins her pause holds have no posting order, so "too like the pin just before it" is
    // judged by the run that dates them after the pause; every other check still applies.
    const pausedFrom = (rawQueue.config as { paused_from?: string }).paused_from;
    const held = new Set(pausedFrom ? queue.variants.filter((v) => !v.release_date).map((v) => v.id) : []);
    const issues = await auditQueue(clone(), chicagoDate());
    expect(issues.filter((i) => !(held.has(i.split(':')[0]!) && i.includes('from a pin released just before it')))).toEqual([]);
    // The retired pins, re-dated as if still waiting to post: the gate holds every one, on
    // the design itself (their images exist, so no pin passes as "image missing").
    expect(retired.length).toBeGreaterThanOrEqual(60);
    for (const v of retired) {
      expect(LEGACY_LAYOUTS, v.id).toContain(v.layout);
      expect(existsSync(join('public', v.image!.path)), v.image!.path).toBe(true);
    }
    const old = clone();
    const ids = new Set(retired.map((v) => v.id));
    old.variants = [...old.variants.filter((v) => !ids.has(v.id)), ...retired.map((v) => ({ ...v, release_date: '2099-01-01' }))];
    const oldIssues = await auditQueue(old, chicagoDate(), { all: true });
    expect(retired.filter((v) => !oldIssues.some((i) => i.startsWith(`${v.id}:`) && !i.includes('image missing'))).map((v) => v.id)).toEqual([]);
  }, 60_000);

  it('refuses sales words, product screenshots, unlicensed or narrow photos, long or unsearched headlines and framed layouts', () => {
    const v = gated.find((x) => x.generation === queue.config.generation) as PinVariant;
    expect(v, 'an unposted pin of the current generation').toBeDefined();
    expect(salesIssue(v)).toBeNull();
    expect(copyIssue(v)).toBeNull();
    expect(photoIssue(v.art)).toBeNull();
    expect(layoutIssue(v)).toBeNull();
    for (const bad of ['Get the Planning Bundle', 'Only $9 today', 'Look inside the real file', 'Preview · not editable', 'Included in the suite']) expect(salesIssue({ ...v, subline: bad }), bad).not.toBeNull();
    expect(salesIssue({ ...v, title: `${v.title} | Wedding Planning Bundle` })).not.toBeNull();
    expect(photoIssue('/product-images/checklist-pdf.png')).not.toBeNull();
    expect(photoIssue('/pinterest/topic-art/courthouse-v2-3.jpg')).toMatch(/retired|screenshot/); // the gavel
    expect(photoIssue('/pinterest/topic-art/checklist-1.jpg')).not.toBeNull(); // stocksnap, 960px
    expect(copyIssue({ ...v, headline: `${v.headline} and every other thing too` })).toMatch(/words/);
    expect(copyIssue({ ...v, headline: 'Lovely Ideas for Your Big Day' })).toMatch(/search phrase/);
    expect(copyIssue({ ...v, headline: `99 ${v.headline}` })).toMatch(/numbered|words/);
    expect(copyIssue({ ...v, title: `Save this: ${v.title}` })).toMatch(/title/);
    expect(layoutIssue({ ...v, layout: 'binder-page' })).toMatch(/retired/);
    expect(layoutIssue({ ...v, layout: 'tab-panel' })).toMatch(/retired/);
    expect(layoutIssue(v, { ...v.image!.shape!, photo_fraction: 0.5 })).toMatch(/60%/);
    expect(layoutIssue(v, { ...v.image!.shape!, brand: 'Dream Wedding Builder' })).toMatch(/brand/);
    expect(layoutIssue(v, { ...v.image!.shape!, brand: 'Wedding Checklist PDF' })).toMatch(/brand/); // the old brand line
  });

  it('pins awaiting her approval never reach a feed, even dated, while the same pin scheduled does', () => {
    // A probe pin awaiting approval (dated, to prove the feed ignores pending outright),
    // plus every real pending pin. The probe is a copy of a gated pin under a fresh id.
    const at = new Date('2027-12-31T18:00:00Z');
    const probe = { ...(gated[0] as PinVariant), id: 'pending-probe-01', release_date: '2027-12-30' };
    const feeds = () => boards.BOARDS.map((board) => buildPinfeed(at, board)).join('\n');
    const saved = { pending: queue.pending, variants: queue.variants, pausedFrom: queue.config.paused_from };
    try {
      delete queue.config.paused_from; // this test is about approval, not her pause
      queue.pending = [...(queue.pending ?? []), probe];
      const xml = feeds();
      for (const v of queue.pending) expect(xml.includes(`utm_content=${v.id}`), v.id).toBe(false);
      // Negative proof: the same pin, scheduled, does reach a feed.
      queue.pending = saved.pending;
      queue.variants = [...saved.variants, probe];
      expect(feeds().includes(`utm_content=${probe.id}`)).toBe(true);
    } finally {
      queue.pending = saved.pending;
      queue.variants = saved.variants;
      if (saved.pausedFrom !== undefined) queue.config.paused_from = saved.pausedFrom;
    }
    for (const v of queue.pending ?? []) expect(v.release_date, v.id).toBeNull();
  });
});

/** Days the dated schedule skips. A skip is allowed only when its first missing day is the
 *  start of a pause she made (config.pause_history): resuming dates from tomorrow and never
 *  backfills, so the pause stays as a gap. */
function gapViolations(days: string[], pauses: string[]): string[] {
  const out: string[] = [];
  for (let i = 1; i < days.length; i += 1) {
    const next = addDays(days[i - 1], 1);
    if (days[i] !== next && !pauses.includes(next)) out.push(`gap in the schedule: ${days[i - 1]} then ${days[i]}`);
  }
  return out;
}

describe('release schedule', () => {
  it('a skipped day is a gap unless her pause started on it', () => {
    const pause = ['2026-12-23'];
    expect(gapViolations(['2026-12-21', '2026-12-22', '2027-01-06', '2027-01-07'], pause)).toEqual([]);
    expect(gapViolations(['2026-12-22', '2027-01-06'], [])).toHaveLength(1);
    expect(gapViolations(['2026-12-21', '2027-01-06'], pause), 'starts a day before the pause').toHaveLength(1);
    expect(gapViolations(['2026-12-23', '2027-01-06'], pause), 'starts a day after the pause').toHaveLength(1);
    expect(gapViolations(['2026-12-22', '2027-01-06', '2027-01-08'], pause), 'a second hole after the resume').toEqual(['gap in the schedule: 2027-01-06 then 2027-01-08']);
  });

  it('lifting the pause dates the held pins from the next day, and the pause is the only gap', () => {
    const q = clone();
    const from = '2026-12-23';
    const resumed = '2027-01-06';
    for (const v of q.variants) if (v.release_date && v.release_date >= from) v.release_date = null;
    const released = q.variants.filter((v) => v.release_date).map((v) => `${v.id}@${v.release_date}`);
    scheduleVariants(q.variants, { pinsPerDay: q.config.pins_per_day, firstDay: resumed });
    const days = [...new Set(q.variants.flatMap((v) => (v.release_date ? [v.release_date] : [])))].sort();
    expect(days.find((d) => d >= from), 'nothing is backfilled into the pause').toBe(resumed);
    expect(q.variants.filter((v) => v.release_date && v.release_date < from).map((v) => `${v.id}@${v.release_date}`), 'a released pin keeps its date').toEqual(released);
    expect(gapViolations(days, q.config.pause_history ?? [])).toEqual([]);
  });

  it('1 pin a day from 17 Oct 2026, pins_per_day from 1 Nov, no gaps, never the same page two days running', () => {
    expect(scheduleViolations(queue.variants, queue.config.pins_per_day).filter((p) => !p.startsWith(`${boards.SPLIT_FROM}: ${boards.BOARDS.length} pins`))).toEqual([]);
    // Spread (from 7 Nov 2026): at most SPREAD.max pins of a page in any SPREAD.days days, each with another photo.
    expect(spreadViolations(queue.variants, '2026-11-07')).toEqual([]);
    const days = [...new Set(dated.map((v) => v.release_date))].sort();
    expect(days[0]).toBe('2026-10-17');
    expect(gapViolations(days, queue.config.pause_history ?? [])).toEqual([]);
    const last = days.at(-1);
    for (const day of days) {
      const n = dated.filter((v) => v.release_date === day).length;
      if (day < PACE_SINCE) expect(n, day).toBe(1);
      // The board-split day carries one pin per board: Pinterest refuses to connect a feed with no items.
      else if (day === boards.SPLIT_FROM) expect(n, day).toBeLessThanOrEqual(boards.BOARDS.length);
      else if (day !== last) expect(n, day).toBe(queue.config.pins_per_day);
      else expect(n, day).toBeLessThanOrEqual(queue.config.pins_per_day);
    }
  });

  it('a refill on few pages never leaves a short day mid-schedule (13 Nov 2026 simulation: 2-pin days)', () => {
    // 6 pages with 1 pin each and 2 pages with 6 each: greedy packing runs out of distinct pages.
    const mk = (path: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${path}-${i}`, path, seq: i, release_date: null as string | null }));
    const vs = [...['a', 'b', 'c', 'd', 'e', 'f'].flatMap((p) => mk(`/${p}`, 1)), ...mk('/big1', 6), ...mk('/big2', 6)];
    scheduleVariants(vs as never, { pinsPerDay: 3, firstDay: '2026-12-01' });
    const days = [...new Set(vs.filter((v) => v.release_date).map((v) => v.release_date!))].sort();
    expect(days.length).toBeGreaterThan(0);
    for (const day of days) expect(vs.filter((v) => v.release_date === day).length, day).toBe(3);
    expect(scheduleViolations(vs as never, 3)).toEqual([]);
    expect(vs.some((v) => !v.release_date), 'leftovers wait undated for the next refill').toBe(true);
  });

  it('the scheduler keeps the rules when pins_per_day is raised, and dates every day it can fill', () => {
    for (const pinsPerDay of [1, 2, 3]) {
      const q = clone();
      const vs = [...q.variants, ...(q.pending ?? [])];
      for (const v of vs) v.release_date = null;
      scheduleVariants(vs, { pinsPerDay, firstDay: '2026-10-17' });
      expect(scheduleViolations(vs, pinsPerDay), `pins_per_day ${pinsPerDay}`).toEqual([]);
      expect(spreadViolations(vs, '2026-10-17'), `pins_per_day ${pinsPerDay}`).toEqual([]);
      const last = vs.map((v) => v.release_date).filter(Boolean).sort().pop()!;
      expect(vs.filter((v) => v.release_date).length).toBeGreaterThan(vs.length / 2);
      // It stopped only because the next day cannot be filled under the rules.
      const next = addDays(last, 1);
      const recent = vs.filter((v) => v.release_date && v.release_date > addDays(next, -SPREAD.days) && v.release_date < next);
      const open = new Set(vs.filter((v) => !v.release_date).filter((v) => {
        const mine = recent.filter((r) => r.path === v.path);
        return !mine.some((r) => r.release_date === last) && mine.length < SPREAD.max && !mine.some((r) => r.art === v.art);
      }).map((v) => v.path));
      expect(open.size, `pins_per_day ${pinsPerDay}`).toBeLessThan(pinsPerDay);
    }
  });

  it('the spread check catches a third pin of a page in 7 days and a repeated photo', () => {
    const pin = (release_date: string, art: string) => ({ path: '/a', art, release_date });
    expect(spreadViolations([pin('2026-12-01', 'x'), pin('2026-12-03', 'y'), pin('2026-12-06', 'z')], '2026-12-01')).toHaveLength(1);
    expect(spreadViolations([pin('2026-12-01', 'x'), pin('2026-12-08', 'y'), pin('2026-12-15', 'z')], '2026-12-01')).toEqual([]);
    expect(spreadViolations([pin('2026-12-01', 'x'), pin('2026-12-04', 'x')], '2026-12-01')).toHaveLength(1);
  });

  it('gateQueue never reworks a pin onto a photo already used by the same page within 7 days', async () => {
    const q = clone();
    const base = q.variants.find((v) => v.path === '/printable-wedding-checklist' && v.generation === q.config.generation && v.image?.shape?.brand === BRAND);
    expect(base).toBeDefined();
    const otherLayout = LAYOUTS.find((l) => l !== base!.layout) ?? base!.layout;
    const otherPalette = Object.keys(PALETTES).find((p) => p !== base!.palette) ?? base!.palette;
    const oldPins: PinVariant[] = ['/pinterest/topic-art/checklist-v4-3.jpg', '/pinterest/topic-art/checklist-v4-4.jpg', '/pinterest/topic-art/checklist-v4-5.jpg'].map((art, idx) => ({
      ...base!,
      id: `spread-guard-old-${idx}`,
      seq: 8990 + idx,
      release_date: `2098-12-${10 + idx}`,
      art,
      layout: otherLayout,
      palette: otherPalette,
      image: undefined,
    }));
    const releasedPin: PinVariant = {
      ...base!,
      id: 'spread-guard-released',
      seq: 9001,
      release_date: '2099-01-04',
      art: '/pinterest/topic-art/checklist-v4-2.jpg',
      layout: otherLayout,
      palette: otherPalette,
      image: undefined,
    };
    const waitingPin: PinVariant = {
      ...base!,
      id: 'spread-guard-waiting',
      seq: 9002,
      release_date: '2099-01-07',
      art: '/pinterest/topic-art/checklist-v4-1.jpg',
      image: undefined,
    };
    const synthetic = { ...q, variants: [...oldPins, releasedPin, waitingPin], questions: [], held: [] };
    await gateQueue(synthetic as never, '2099-01-05', {
      render: async (cand: PinVariant) => ({
        image: { path: base!.image!.path, length: base!.image!.length },
        text: base!.image!.text,
        shape: cand.art === '/pinterest/topic-art/checklist-v4-1.jpg'
          ? { ...base!.image!.shape!, photo_fraction: 0.4 }
          : base!.image!.shape,
      }),
    });
    expect(synthetic.held).toEqual([]);
    expect(waitingPin.art).not.toBe('/pinterest/topic-art/checklist-v4-2.jpg');
    expect(spreadViolations(synthetic.variants, '2099-01-05')).toEqual([]);
  });

  it('the check itself catches the same page on consecutive days', () => {
    expect(scheduleViolations([{ path: '/a', release_date: '2026-10-17' }, { path: '/a', release_date: '2026-10-18' }], 1)).toHaveLength(1);
  });
});

describe('feed at a fixed clock', () => {
  const dueIds = (today: string) => new Set(queue.variants.filter((v) => v.release_date && v.release_date <= today).map((v) => v.id));
  const dripIds = (items: FeedItem[]) => new Set(items.map((i) => new URL(i.link).searchParams.get('utm_content')).filter(Boolean));

  it('on 16 Oct 2026 shows exactly the six launch items', () => {
    const items = feedAt('2026-10-16T17:00:00Z');
    expect(items.map((i) => new URL(i.link).pathname)).toEqual(launchPaths);
    expect(dripIds(items).size).toBe(0);
  });

  it('switches day at midnight America/Chicago, one new item a day', () => {
    expect(chicagoDate(new Date('2026-10-17T04:59:00Z'))).toBe('2026-10-16');
    expect(feedAt('2026-10-17T04:59:00Z')).toHaveLength(6);
    const first = feedAt('2026-10-17T05:01:00Z');
    expect(first).toHaveLength(7);
    expect(dripIds(first)).toEqual(dueIds('2026-10-17'));
    for (const day of ['2026-10-18', '2026-10-25', '2026-11-05']) {
      const items = feedAt(`${day}T18:00:00Z`);
      expect(dripIds(items), day).toEqual(dueIds(day));
      expect(items.length, day).toBe(6 + dueIds(day).size);
      expect(dripIds(items).size - dripIds(feedAt(`${addDays(day, -1)}T18:00:00Z`)).size, day).toBe(queue.variants.filter((v) => v.release_date === day).length);
    }
  });

  it('each feed lists newest first and never more than 50 items', () => {
    for (const board of boards.BOARDS) {
      const late = parseFeed(buildPinfeed(new Date('2027-12-31T18:00:00Z'), board)).items;
      expect(late.length, board.slug).toBeLessThanOrEqual(50);
      expect(late.length, board.slug).toBeGreaterThan(0);
      const dates = late.map((i) => Date.parse(i.pubDate)).filter((_, i) => new URL(late[i].link).searchParams.has('utm_content'));
      for (let i = 1; i < dates.length; i += 1) expect(dates[i]).toBeLessThanOrEqual(dates[i - 1]);
    }
    expect(dueVariants(queue.variants, '2027-12-31', 50).length).toBe(Math.min(50, dated.length));
  });

  it('every link is an on-site page with the pinfeed utm params; drip links add utm_content=<variant id>', () => {
    for (const item of feedAt('2027-12-31T18:00:00Z')) {
      const link = new URL(item.link);
      expect(link.host).toBe(HOST);
      expect(link.protocol).toBe('https:');
      expect(owned.has(link.pathname) || link.pathname.startsWith('/questions/'), link.pathname).toBe(true);
      expect(link.pathname).not.toMatch(/checkout|order|api|stripe/i);
      const params = Object.fromEntries(link.searchParams);
      const base = { utm_source: 'pinterest', utm_medium: 'organic', utm_campaign: 'pinfeed' };
      if (params.utm_content) {
        const variant = [...queue.variants, ...(queue.questions ?? [])].find((v) => v.id === params.utm_content);
        expect(variant, params.utm_content).toBeTruthy(); expect(new URL(hrefFrom(HOST, variant!.path), `https://${HOST}`).pathname).toBe(link.pathname);
        expect(params).toEqual({ ...base, utm_content: variant!.id });
      } else {
        expect(launchPaths).toContain(link.pathname);
        expect(params).toEqual(base);
      }
      expect(new URL(item.enclosure!.url).host).toBe(HOST);
    }
  });
});

describe('auto-refill', () => {
  const lastDay = dated.map((v) => v.release_date).sort().pop()!;

  it('triggers below refill_threshold pins in stock and not at it; pins awaiting approval are stock', () => {
    const q = clone();
    q.pending = [];
    // A boundary needs a dated schedule: give every waiting (or held) pin its own later day.
    q.variants.filter((v) => !v.release_date).forEach((v, i) => { v.release_date = addDays('2027-06-01', i); });
    const left = (today: string) => q.variants.filter((v) => !v.release_date || v.release_date > today).length;
    const days = [...new Set(q.variants.map((v) => v.release_date!))].sort().reverse();
    const at = days.find((d) => left(d) >= q.config.refill_threshold)!;
    const below = days[days.indexOf(at) - 1];
    expect(needsRefill(q, at)).toBe(false);
    expect(left(below)).toBeLessThan(q.config.refill_threshold);
    expect(needsRefill(q, below)).toBe(true);
    // Pins drawn and awaiting her approval stop a refill that would plan more she has not seen.
    q.pending = Array.from({ length: q.config.refill_threshold - left(below) }, (_, i) => ({ ...q.variants[0], id: `pending-${i}` }));
    expect(needsRefill(q, below)).toBe(false);
  });

  it('a refill adds refill_batch new, distinct variants, fewest-variant pages first, and dates them after the queue', () => {
    const q = clone();
    const pages = q.pages.map((p) => ({ ...p, angles: anglesFor(p.path) }));
    const planned = planRefill(q, pages, q.config.refill_batch);
    expect(planned).toHaveLength(q.config.refill_batch);
    const ids = new Set(q.variants.map((v) => v.id));
    for (const v of planned) expect(ids.has(v.id), v.id).toBe(false);
    // Fewest-variant pages first: no page received a pin while another page that still had
    // an unused angle sat two or more pins behind it.
    // Stock counts the pins awaiting her approval too.
    const total = (path: string) => [...q.variants, ...(q.pending ?? [])].filter((v) => v.path === path).length + planned.filter((v) => v.path === path).length;
    const open = pages.filter((p) => anglesFor(p.path).length > total(p.path));
    const receivers = pages.filter((p) => planned.some((v) => v.path === p.path));
    expect(receivers.length).toBeGreaterThan(1);
    if (open.length) expect(Math.max(...receivers.map((p) => total(p.path))) - Math.min(...open.map((p) => total(p.path)))).toBeLessThanOrEqual(1);
    q.variants.push(...planned);
    scheduleVariants(q.variants, { pinsPerDay: q.config.pins_per_day, firstDay: addDays(lastDay, -12) });
    // The last dated day of the queue may be part-filled; the refill tops it up first.
    // A day the pool cannot fill is left undated (scheduleVariants: a short day reads as a
    // stalled drip), so at most pins_per_day - 1 pins, planned or older, wait undated for
    // the next refill; every other planned pin is dated, never before the queue's last day.
    // (4 Dec 2026: a refill whose tail was one page left guides-wedding-week-checklist-02
    // undated, and the old "every planned pin dated" check failed on that valid schedule.)
    expect(planned.filter((v) => v.release_date).every((v) => v.release_date! >= lastDay)).toBe(true);
    expect(planned.filter((v) => v.release_date).length).toBeGreaterThanOrEqual(planned.length - (q.config.pins_per_day - 1));
    expect(q.variants.filter((v) => !v.release_date).length).toBeLessThan(q.config.pins_per_day);
    expect(scheduleViolations(q.variants, q.config.pins_per_day).filter((p) => !p.startsWith(`${boards.SPLIT_FROM}: ${boards.BOARDS.length} pins`))).toEqual([]);
  });

  it('a new pin never repeats a photo its page already shows, and a waiting repeat is moved to an unused photo (wedding-budget-tradeoffs-04, drip red 2-3 Dec 2026)', () => {
    // The 3 Dec 2026 shape: a --redraw moved the page's photos out of rotation order, so the
    // rotation's pick for the next pin was a photo pin 02 already showed.
    const art = ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'];
    const page = { path: '/wedding-budget-tradeoffs', art, angles: anglesFor('/wedding-budget-tradeoffs') };
    const base = clone().variants.find((v) => v.path === page.path) as PinVariant;
    const pin = (n: number, a: string, release_date: string | null) => ({ ...base, id: `wedding-budget-tradeoffs-0${n}`, seq: 9000 + n, art: a, release_date });
    const q = clone();
    q.variants = [pin(1, 'b.jpg', '2026-11-21'), pin(2, 'a.jpg', '2026-11-29'), pin(3, 'd.jpg', '2026-12-06')];
    q.pending = [];
    for (let start = 0; start < 4; start += 1) {
      const [next] = planRefill(q, [page], 1);
      expect(next, 'a pin is planned').toBeDefined();
      expect(next.art, `rotation start ${start}`).toBe('c.jpg');
    }
    // Every photo taken: a repeat is allowed rather than no pin at all.
    q.variants.push(pin(4, 'c.jpg', null));
    expect(art).toContain(planRefill(q, [page], 1)[0]?.art);
    // A waiting pin that repeats a released pin's photo moves to the unused one; the
    // released pin keeps its photo, and a pin with nothing free left keeps its own.
    const live = [pin(1, 'b.jpg', '2026-11-21'), pin(2, 'a.jpg', '2026-11-29'), pin(3, 'd.jpg', '2026-12-06'), pin(4, 'a.jpg', null)];
    const changed = dedupePageArt(live, [page], '2026-12-04');
    expect(changed.map((v) => v.id)).toEqual(['wedding-budget-tradeoffs-04']);
    expect(live.map((v) => v.art)).toEqual(['b.jpg', 'a.jpg', 'd.jpg', 'c.jpg']);
    expect(new Set(live.map((v) => v.art)).size).toBe(4);
    const full = [...live, pin(5, 'b.jpg', null)];
    expect(dedupePageArt(full, [page], '2026-12-04')).toEqual([]);
    // A waiting pin dated later than a released one never takes the released pin's photo.
    const order = [pin(1, 'a.jpg', null), pin(2, 'a.jpg', '2026-11-29')];
    expect(dedupePageArt(order, [page], '2026-12-04').map((v) => v.id)).toEqual(['wedding-budget-tradeoffs-01']);
    expect(order[1].art).toBe('a.jpg');
    // A pin she approved as drawn (a frozen generation) is never moved, even while waiting.
    const frozen = [pin(1, 'a.jpg', null), pin(2, 'a.jpg', null)];
    expect(dedupePageArt(frozen, [page], '2026-12-04', (v) => v.id.endsWith('-02')).map((v) => v.id)).toEqual(['wedding-budget-tradeoffs-01']);
    expect(frozen[1].art).toBe('a.jpg');
  });

  it('a page that joins later gets its pins before the old pages get more', () => {
    const q = clone();
    const joining = '/guides/elopement-planning-checklist';
    q.pages = q.pages.filter((p) => p.path !== joining);
    q.variants = q.variants.filter((v) => v.path !== joining);
    // The refill is offered only pages the site still serves, exactly as
    // scripts/pinterest/pin_queue.mjs filters them; a retired guide left in q.pages
    // with no pins is never a candidate.
    const live = q.pages.filter((p) => ownership.routes.some((r) => r.host === HOST && r.path === p.path) && !Object.hasOwn(rescue.redirects, p.path));
    const pages = [...live, { path: joining, art: ['product-images/checklist-pdf.png'], joined: '2026-11-20' }].map((p) => ({ ...p, angles: anglesFor(p.path) }));
    const planned = planRefill(q, pages, 3);
    expect(planned[0].path).toBe(joining);
  });

  it('every product and guide page the site serves has a source record, so a new one can join with truthful copy', () => {
    // Pages added since the last weekly run are not in known_pages yet; the refill adds them.
    for (const path of eligiblePaths()) expect(pageSource(path), path).not.toBeNull();
    // Product, guide and hub pages can always derive more angles from their source; a
    // planner landing (figures and lists that cut into fragments) derives none and must
    // carry a hand-written angle for every photo of its topic.
    for (const page of queue.pages) {
      if (pageSource(page.path)?.kind === 'landing') {
        expect(derivedAngles(page.path), page.path).toEqual([]);
        expect(anglesFor(page.path).length, page.path).toBeGreaterThanOrEqual(new Set(stock.filter((v) => v.path === page.path).map((v) => v.art)).size);
        expect(anglesFor(page.path).length, page.path).toBeGreaterThan(0);
      } else expect(derivedAngles(page.path).length, page.path).toBeGreaterThan(0);
    }
  });
});

describe('topic boards: one feed per board, every pin in exactly one', () => {
  it('each feed carries only its own board, the topic feeds nothing released before the split', () => {
    const seen = new Map<string, string>();
    for (const board of boards.BOARDS) {
      for (const item of parseFeed(buildPinfeed(new Date('2027-12-31T18:00:00Z'), board)).items) {
        const link = new URL(item.link);
        const id = link.searchParams.get('utm_content') ?? `launch:${link.pathname}`;
        expect(seen.get(id), `${id} in ${seen.get(id)} and ${board.slug}`).toBeUndefined();
        seen.set(id, board.slug);
        if (board.slug === boards.MAIN_BOARD.slug) continue;
        const pin = [...queue.variants, ...(queue.questions ?? [])].find((v) => v.id === id)!;
        expect(pin.release_date! >= boards.SPLIT_FROM, id).toBe(true);
        expect(boards.boardFor(pin.path, pin.title).slug, id).toBe(board.slug);
      }
    }
    expect(seen.size).toBeGreaterThan(boards.BOARDS.length * 3);
  });

  it('every topic board has a pin on the split day, so its feed is not empty when connected', () => {
    for (const board of boards.BOARDS.slice(1)) {
      expect(parseFeed(buildPinfeed(new Date(`${boards.SPLIT_FROM}T18:00:00Z`), board)).items.length, board.slug).toBeGreaterThan(0);
    }
  });

  it('every topic board is fed: a served page in the drip routes to it and it has pins dated since the split (vendors-budget had none, 7 Nov 2026)', () => {
    const unfed = (q: PinQueue) => boards.BOARDS.filter((board) => {
      const served = q.pages.filter((p) => owned.has(p.path) && !Object.hasOwn(rescue.redirects, p.path) && boards.boardFor(p.path).slug === board.slug);
      const pins = q.variants.filter((v) => v.release_date && v.release_date >= boards.SPLIT_FROM && served.some((p) => p.path === v.path));
      return served.length === 0 || pins.length === 0;
    }).map((b) => b.slug);
    expect(boards.BOARDS.length).toBeGreaterThanOrEqual(4);
    expect(unfed(queue)).toEqual([]);
    // Each budget pin has its own photo within its page.
    const budget = queue.variants.filter((v) => boards.boardFor(v.path).slug === 'vendors-budget' && v.release_date && v.release_date >= boards.SPLIT_FROM);
    // Waiting (undated) pins count too: an undated repeat goes red here, not on the day the
    // drip dates it (wedding-budget-tradeoffs-04 sat undated with pin 02's photo until 2 Dec 2026).
    const budgetAll = queue.variants.filter((v) => boards.boardFor(v.path).slug === 'vendors-budget' && (!v.release_date || v.release_date >= boards.SPLIT_FROM));
    for (const path of new Set(budgetAll.map((v) => v.path))) {
      const arts = budgetAll.filter((v) => v.path === path).map((v) => v.art);
      expect(new Set(arts).size, path).toBe(arts.length);
    }
    // Negative proof: without the budget landings the board is unfed again.
    const without = clone();
    without.pages = without.pages.filter((p) => !budget.some((v) => v.path === p.path));
    expect(unfed(without)).toContain('vendors-budget');
  });

  it('a question page goes to the board its words name, else the first board', () => {
    expect(boards.boardFor('/questions/a', 'how much does a courthouse wedding cost').slug).toBe('small-weddings');
    expect(boards.boardFor('/questions/b', 'when to book a wedding photographer').slug).toBe('vendors-budget');
    expect(boards.boardFor('/questions/c', 'what to put in a wedding day emergency kit').slug).toBe('wedding-day');
    expect(boards.boardFor('/questions/d', 'how to plan a wedding in 6 months').slug).toBe(boards.MAIN_BOARD.slug);
  });
});

describe('pin copy from a guide never prints a clause cut out of a sentence', () => {
  it('keeps whole short sentences and short list items, drops fragments', () => {
    const facts = guideFacts('Order early. Allow time for alterations because the order window, not the wedding date, sets the pace, which matters. Bring the license, the rings, and two witnesses.');
    expect(facts).toContain('Order early');
    expect(facts).toContain('Bring the license');
    expect(facts).toContain('Rings');
    expect(facts).toContain('Two witnesses');
    for (const f of facts) expect(f, f).not.toMatch(/^(Because|Not|Which)\b/);
  });
});

describe('stop rule: 0 visits at 4 weeks -> new format; 8 weeks -> pause (never delete)', () => {
  const week = (d: string, total: number | null, status = 'MEASURED') => ({ generated_at: `${d}T12:00:00Z`, status, total });
  const cfg = () => JSON.parse(JSON.stringify(queue.config));
  const zeros = ['2026-11-07', '2026-11-14', '2026-11-21', '2026-11-28'].map((d) => week(d, 0));

  it('keeps the pace before 4 weeks, with fewer than 4 measured weeks, or with any visit', () => {
    expect(decidePace(cfg(), zeros, '2026-11-28').action).toBe('keep');
    expect(decidePace(cfg(), zeros.slice(0, 3), '2026-11-30').action).toBe('keep');
    expect(decidePace(cfg(), [...zeros.slice(0, 3), week('2026-11-28', 1)], '2026-11-30').action).toBe('keep');
    // A named stop is not a zero.
    expect(decidePace(cfg(), [...zeros.slice(0, 3), week('2026-11-28', null, 'NAMED_STOP')], '2026-11-30').action).toBe('keep');
  });

  it('switches to the new format after 4 zero weeks, then pauses after 4 more, dropping only unreleased dates', () => {
    const c = cfg();
    const d1 = decidePace(c, zeros, '2026-11-29');
    expect(d1.action).toBe('fallback');
    applyFallback(c, '2026-11-29', d1.reason);
    expect(c.layouts).toEqual(c.pace.fallback.layouts);
    expect(c.pace.fell_back_at).toBe('2026-11-29');
    const more = ['2026-12-05', '2026-12-12', '2026-12-19', '2026-12-26'].map((d) => week(d, 0));
    expect(decidePace(c, [...zeros, ...more], '2026-12-20').action).toBe('keep');
    const d2 = decidePace(c, [...zeros, ...more], '2026-12-27');
    expect(d2.action).toBe('pause');
    const vs = [{ release_date: '2026-12-01' }, { release_date: '2026-12-30' }];
    applyPause(c, vs, '2026-12-27', d2.reason);
    expect(vs.map((v) => v.release_date)).toEqual(['2026-12-01', null]);
    expect(decidePace(c, [], '2027-01-10').action).toBe('pause');
  });
});

describe('every live search-loop question page becomes a pin (spry brain, 1 Nov 2026)', () => {
  it('reads the meta description whatever order its attributes are in', () => {
    expect(metaDescription('<meta content="Answer first." name="description"/>')).toBe('Answer first.');
    expect(metaDescription('<meta name="description" content="Answer first.">')).toBe('Answer first.');
    expect(metaDescription('<meta content="Not this." property="og:description"/>')).toBe('');
  });

  it('builds a pin for each live question page (18 Nov 2026: 12 of 12 were skipped)', () => {
    const config = JSON.parse(readFileSync('search-loop.config.json', 'utf8'));
    const pages = searchLoopPages(config, JSON.parse(readFileSync('data/search-loop/pages.json', 'utf8')));
    expect(pages.length).toBeGreaterThan(0);
    const skipped = pages.filter((page) => !questionPin(page, config, 'q-test')).map((page) => page.route);
    expect(skipped).toEqual([]);
    const diy = pages.find((page) => /\bdiy\b/.test(page.query) && /\bpdf\b|printable/.test(page.query));
    expect(diy, 'a live diy question page').toBeDefined();
    expect(questionPin({ ...diy!, query: 'diy wedding checklist pdf', label: undefined }, config, 'q-test')!.title).toBe('DIY wedding checklist PDF');
  });
});

describe('the account is "Dream Wedding" (her catch 4 Dec 2026: the profile still said Wedding Checklist PDF)', () => {
  // "Wedding Checklist PDF" is the $9 product's real name and stays wherever a pin names
  // that product; it is never the brand line or a board feed's name.
  it('every pin not yet posted is drawn with the brand line Dream Wedding, by both renderers', () => {
    expect(BRAND).toBe('Dream Wedding');
    // render_pin.py draws the line; its BRAND is what each image's stored shape reports.
    expect(readFileSync('scripts/pinterest/render_pin.py', 'utf8')).toMatch(/^BRAND = 'Dream Wedding'$/m);
    const waiting = [...queue.variants, ...(queue.questions ?? [])].filter((v) => !(v.release_date && v.release_date <= chicagoDate()) && !isFrozen(v, queue.config));
    expect(waiting.length).toBeGreaterThan(0);
    for (const v of waiting) {
      expect(v.image?.shape?.brand, v.id).toBe('Dream Wedding');
      expect(v.image?.text?.find((t) => t.role === 'brand')?.lines, v.id).toEqual(['Dream Wedding']);
    }
  });

  it('each board feed is named Dream Wedding, and the product pins keep the product name', () => {
    for (const board of boards.BOARDS) {
      const channel = buildPinfeed(new Date('2026-12-05T18:00:00Z'), board).match(/<channel>\s*<title>([^<]*)<\/title>/)?.[1]?.replace(/&amp;/g, "&");
      expect(channel, board.slug).toBe(board.slug === boards.MAIN_BOARD.slug ? 'Dream Wedding' : `Dream Wedding: ${board.name}`);
    }
    // The $9 product's own pins still say what it is.
    expect(pinItems.find((p) => p.path === '/products/checklist-pdf')?.title).toMatch(/^Wedding Checklist PDF: /);
    expect(angles['/products/checklist-pdf'][0]).toMatchObject({ eyebrow: 'WEDDING CHECKLIST PDF', title: expect.stringMatching(/^Wedding Checklist PDF: /) });
  });
});

describe('her pause of 23 Dec 2026', () => {
  it('no waiting pin carries a date on or after the pause day, so nothing releases itself', () => {
    const from = (rawQueue.config as { paused_from?: string }).paused_from;
    if (!from) return; // the pause was lifted
    const all = [...queue.variants, ...(queue.questions ?? [])];
    expect(all.length).toBeGreaterThan(0);
    expect(all.filter((v) => v.release_date && v.release_date >= from).map((v) => v.id)).toEqual([]);
  });

  it('a pause is written down in pause_history, which outlives the paused_from line', () => {
    const { paused_from: from, pause_history: history } = rawQueue.config as { paused_from?: string; pause_history?: string[] };
    expect(history, 'the 23 Dec pause').toContain('2026-12-23');
    if (from) expect(history).toContain(from);
  });
});

describe('her pause (config.paused_from) in the refill script', () => {
  // The script also drops the pin of a question page the search engine has merged away
  // (paused or not), so only pins of live pages can be expected to stay.
  const liveRoutes = () => new Set(searchLoopPages(
    JSON.parse(readFileSync('search-loop.config.json', 'utf8')),
    JSON.parse(readFileSync('data/search-loop/pages.json', 'utf8'))
  ).map((p) => p.route));
  // The real script in a throwaway copy of the repo: the queue is a copy and the drawn pins
  // are empty stand-ins, so nothing in the checkout can change.
  function sandbox(edit: (q: PinQueue) => void) {
    const repo = process.cwd();
    const dir = mkdtempSync(join(tmpdir(), 'pin-pause-'));
    const link = (from: string, skip: string[]) => {
      mkdirSync(join(dir, from), { recursive: true });
      for (const e of readdirSync(join(repo, from))) if (!skip.includes(e)) symlinkSync(join(repo, from, e), join(dir, from, e));
    };
    link('.', ['.git', 'node_modules', 'data', 'public']);
    link('data', ['pinterest']);
    cpSync(join(repo, 'data/pinterest'), join(dir, 'data/pinterest'), { recursive: true });
    link('public', ['pinterest']);
    link('public/pinterest', ['drip']);
    mkdirSync(join(dir, 'public/pinterest/drip'));
    for (const e of readdirSync(join(repo, 'public/pinterest/drip'))) writeFileSync(join(dir, 'public/pinterest/drip', e), '');
    const file = join(dir, 'data/pinterest/queue.json');
    const q = JSON.parse(readFileSync(file, 'utf8')) as PinQueue;
    edit(q);
    writeFileSync(file, `${JSON.stringify(q, null, 2)}\n`);
    return {
      run: (...args: string[]) => spawnSync('node', [join(repo, 'scripts/pinterest/pin_queue.mjs'), '--today', '2027-01-05', ...args], { cwd: dir, encoding: 'utf8' }),
      text: () => readFileSync(file, 'utf8'),
      read: () => JSON.parse(readFileSync(file, 'utf8')) as PinQueue,
      drop: () => rmSync(dir, { recursive: true, force: true })
    };
  }
  const slipped = (q: PinQueue) => {
    q.config.paused_from = '2026-12-23';
    q.variants[q.variants.length - 1]!.release_date = '2026-12-30';
    // One question page loses its pin (the script would pin it again) and one pin is dated late.
    q.questions![0] = { ...q.questions![0]!, id: 'q-late-probe', release_date: '2026-12-30' };
  };

  it('dates nothing and pins no question page, and clears any date on or after the pause day', () => {
    const box = sandbox(slipped);
    try {
      const before = box.read();
      const live = liveRoutes();
      before.questions = before.questions!.filter((q) => live.has(q.path));
      expect(before.questions.length).toBeGreaterThan(0);
      const run = box.run();
      expect(run.status, run.stderr).toBe(0);
      expect(run.stdout).toContain('PINTEREST_PAUSED_BY_OWNER');
      const after = box.read();
      const dated = (q: PinQueue) => [...q.variants, ...(q.questions ?? [])].filter((v) => v.release_date && v.release_date < '2026-12-23').map((v) => `${v.id} ${v.release_date}`).sort();
      expect([...after.variants, ...(after.questions ?? [])].filter((v) => v.release_date && v.release_date >= '2026-12-23').map((v) => v.id)).toEqual([]);
      expect(dated(after), 'released pins keep their dates').toEqual(dated(before));
      expect(after.questions!.map((v) => v.id), 'no question page pinned').toEqual(before.questions!.filter((v) => v.release_date! < '2026-12-23').map((v) => v.id));
    } finally { box.drop(); }
  }, 60_000);

  it.each([['--requeue'], ['--start-today'], ['--approve', 'any-generation']])('refuses %s while paused and writes nothing', (...flags) => {
    const box = sandbox(slipped);
    try {
      const before = box.text();
      const run = box.run(...flags);
      expect(run.status).toBe(1);
      expect(run.stderr).toContain('NAMED STOP: PINTEREST_PAUSED_BY_OWNER');
      expect(box.text()).toBe(before);
    } finally { box.drop(); }
  }, 60_000);

  it('after the pause, a backlog of question pages comes out at most pins_per_day a day', () => {
    const q = (dates: string[]) => ({ config: { pins_per_day: 3 }, questions: dates.map((release_date) => ({ release_date })) });
    expect(questionSlots(q([]), '2027-01-05')).toBe(3);
    expect(questionSlots(q(['2027-01-04', '2027-01-05', '2027-01-05']), '2027-01-05')).toBe(1);
    expect(questionSlots(q(['2027-01-05', '2027-01-05', '2027-01-05', '2027-01-05']), '2027-01-05')).toBe(0);
  });

  it('after the pause, a day that already has its question pins draws no more', () => {
    // Every drip pin is already out and no refill is due, so the only thing left to draw
    // would be a question pin (and this run needs no Pillow).
    const box = sandbox((q) => {
      delete q.config.paused_from;
      q.config.refill_threshold = 0;
      for (const v of q.variants) if (!v.release_date || v.release_date > '2026-12-22') v.release_date = '2026-12-22';
      q.pending = [];
      const live = liveRoutes();
      q.questions = q.questions!.filter((v) => live.has(v.path)).slice(1, 4).map((v) => ({ ...v, release_date: '2027-01-05' }));
    });
    try {
      const before = box.read().questions!.map((v) => v.id);
      const run = box.run();
      expect(run.status, run.stderr).toBe(0);
      expect(box.read().questions!.map((v) => v.id)).toEqual(before);
    } finally { box.drop(); }
  }, 60_000);
});
