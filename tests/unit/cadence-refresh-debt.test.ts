import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

// Refresh debt governs publishing. On 2026-10-30 the 69 guides first published on
// 2026-07-30 crossed the 91-day window together and cadence_gate.js exited 1 on
// both scheduled lanes, with no lane able to clear it. These cases pin the shape
// that replaced it: publishing into debt fails, debt with nothing new published is
// a named HOLD the publisher also obeys, and a gate that measured nothing fails.

const ROOT = process.cwd();
const GATE = path.join(ROOT, 'scripts/cadence_gate.js');
const require = createRequire(import.meta.url);
const { refreshDebt } = require(path.join(ROOT, 'scripts/cadence/refresh_debt.cjs'));

const POLICY = { refresh_window_days: 91, high_value_window_days: 30, stale_tolerance_pct: 20, new_pages_per_week: 4, refresh_capacity_per_week: 25, require_lastmod: true };

function fixture(pages: { loc: string; lastmod: string }[], known: string[] | null) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-'));
  fs.mkdirSync(path.join(dir, 'artifacts/sitemaps'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'data/cadence'), { recursive: true });
  if (pages.length) {
    fs.writeFileSync(path.join(dir, 'artifacts/sitemaps/example.com.xml'),
      `<?xml version="1.0"?>\n<urlset>\n${pages.map((p) => `<url><loc>${p.loc}</loc><lastmod>${p.lastmod}</lastmod></url>`).join('\n')}\n</urlset>\n`);
  }
  fs.writeFileSync(path.join(dir, 'data/cadence/policy.json'), JSON.stringify(POLICY));
  if (known) fs.writeFileSync(path.join(dir, 'data/cadence/known_urls.json'), JSON.stringify({ urls: known }));
  return dir;
}
const run = (dir: string, today: string, flags: string[] = []) => {
  const r = spawnSync(process.execPath, [GATE, ...flags], { cwd: dir, env: { ...process.env, CADENCE_TODAY: today }, encoding: 'utf8' });
  const report = JSON.parse(fs.readFileSync(path.join(dir, 'reports/cadence/cadence-gate.json'), 'utf8'));
  const queue = JSON.parse(fs.readFileSync(path.join(dir, 'reports/cadence/refresh-queue.json'), 'utf8'));
  return { status: r.status, out: r.stdout, report, queue };
};

// 10 pages: 6 dated 2026-07-30 (the real cohort), 4 recent.
const library = [
  ...Array.from({ length: 6 }, (_, i) => ({ loc: `https://example.com/guides/old-${i}`, lastmod: '2026-07-30' })),
  ...Array.from({ length: 4 }, (_, i) => ({ loc: `https://example.com/guides/new-${i}`, lastmod: '2026-10-20' })),
];
const locs = library.map((p) => p.loc);

describe('cadence gate: refresh debt governs publishing', () => {
  it('debt with nothing new published is a named HOLD, exit 0, with the oldest pages queued', () => {
    const r = run(fixture(library, locs), '2026-10-30');
    expect(r.report.urls).toBe(10);
    expect(r.report.stale_over_window).toBe(6);
    expect(r.status).toBe(0);
    expect(r.report.status).toBe('HOLD');
    expect(r.report.hold).toMatch(/^REFRESH_DEBT: /);
    expect(r.out).toContain('NAMED STOP  REFRESH_DEBT');
    // 6 stale, 20% of 10 allowed = 2, so 4 must be refreshed.
    expect(r.report.refreshes_needed).toBe(4);
    expect(r.queue.queue.length).toBe(6);
    expect(r.queue.queue[0]).toMatchObject({ lastmod: '2026-07-30', registry_slug: 'old-0' });
  });

  it('publishing even one new URL into refresh debt blocks, exit 1', () => {
    const extra = [...library, { loc: 'https://example.com/guides/brand-new', lastmod: '2026-10-30' }];
    const r = run(fixture(extra, locs), '2026-10-30');
    expect(r.status).toBe(1);
    expect(r.report.status).toBe('BLOCKED');
    expect(r.report.blocking.join(' ')).toMatch(/published_into_refresh_debt: 1 URL/);
  });

  it('debt with no URL ledger cannot prove nothing was published, so it blocks', () => {
    const r = run(fixture(library, null), '2026-10-30');
    expect(r.status).toBe(1);
    expect(r.report.blocking.join(' ')).toMatch(/^refresh_debt: .*no URL ledger/);
  });

  it('warns two weeks before a cohort crosses the window', () => {
    const r = run(fixture(library, locs), '2026-10-20');
    expect(r.status).toBe(0);
    expect(r.report.status).toBe('CLEAR');
    expect(r.report.warnings.join(' ')).toMatch(/refresh_debt_approaching: 6 of 10 pages/);
    expect(r.queue.queue.length).toBe(0);
  });

  it('a gate that found no sitemap URLs has measured nothing and fails', () => {
    const r = run(fixture([], []), '2026-10-30');
    expect(r.report.urls).toBe(0);
    expect(r.status).toBe(1);
    expect(r.report.blocking.join(' ')).toMatch(/no_sitemap_urls/);
  });
});

describe('cadence gate: refresh debt is enforced in the publish lane, a note in the merge gate', () => {
  it('in the merge gate, debt with no ledger and a new URL is a note, exit 0', () => {
    const extra = [...library, { loc: 'https://example.com/guides/brand-new', lastmod: '2026-10-30' }];
    for (const [pages, known] of [[library, null], [extra, locs]] as const) {
      const r = run(fixture([...pages], known ? [...known] : null), '2026-10-30', ['--merge-gate']);
      expect(r.status).toBe(0);
      expect(r.report.lane).toBe('merge_gate');
      expect(r.report.blocking).toEqual([]);
      expect(r.report.warnings.join(' ')).toMatch(/refresh_debt \(enforced in the publish lane, not the merge gate\): 6 of 1[01] pages/);
      expect(r.queue.queue.length).toBe(6);
    }
  });

  it('in the merge gate, every other blocking condition still blocks', () => {
    expect(run(fixture([], []), '2026-10-30', ['--merge-gate']).status).toBe(1);
    const burst = [...library, ...Array.from({ length: 5 }, (_, i) => ({ loc: `https://example.com/guides/burst-${i}`, lastmod: '2026-10-20' }))];
    const r = run(fixture(burst, locs), '2026-10-20', ['--merge-gate']);
    expect(r.status).toBe(1);
    expect(r.report.blocking.join(' ')).toMatch(/^weekly_cap: 5 URLs/);
  });

  it('CI runs the merge-gate mode; the publish lane runs the enforcing gate', () => {
    const ci = fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8');
    const lane = fs.readFileSync(path.join(ROOT, '.github/workflows/full-safe-autonomy.yml'), 'utf8');
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    expect(pkg.scripts['cadence:gate:merge']).toBe('node scripts/cadence_gate.js --merge-gate');
    expect(pkg.scripts['cadence:gate']).toBe('node scripts/cadence_gate.js');
    expect(ci).toMatch(/run: npm run cadence:gate:merge\b/);
    expect(ci).not.toMatch(/run: npm run cadence:gate\s*$/m);
    expect(lane).toMatch(/run: npm run cadence:gate\s*$/m);
  });
});

describe('refresh_debt.cjs is the one implementation both readers use', () => {
  it('computes the debt the gate and the publisher act on', () => {
    const urls = new Map(library.map((p) => [p.loc, p.lastmod] as [string, string]));
    const d = refreshDebt(urls, POLICY, new Date('2026-10-30'));
    expect(d.dated).toBe(10);
    expect(d.stale).toBe(6);
    expect(d.over_tolerance).toBe(true);
    expect(d.refreshes_needed).toBe(4);
    const before = refreshDebt(urls, POLICY, new Date('2026-10-29'));
    expect(before.stale).toBe(0);
    expect(before.approaching).toBe(true);
  });

  it('the publisher zeroes its budget on refresh debt and names the stop', () => {
    const src = fs.readFileSync(path.join(ROOT, 'scripts/authority_scale/publish_authority_batch.mjs'), 'utf8');
    expect(src).toContain("from '../cadence/refresh_debt.cjs'");
    expect(src).toMatch(/const budget = debt\.over_tolerance \? 0 : /);
    expect(src).toContain("code: 'HELD_REFRESH_DEBT'");
    expect(src).toMatch(/HELD_REFRESH_DEBT: '/);
    const gate = fs.readFileSync(GATE, 'utf8');
    expect(gate).toContain("require('./cadence/refresh_debt.cjs')");
    expect(gate).not.toMatch(/function sitemapUrls\(/);
  });
});

// Owner ruling 1 Nov 2026: the shared search engine (search-loop.config.json) publishes
// its /questions/ pages straight away at its own pace. Before this, its first publish
// day would have turned the daily CI red (weekly_cap and published_into_refresh_debt)
// and its fresh dates would have diluted the guide library's stale share.
describe('cadence gate: engine-owned URLs are outside the freshness rule', () => {
  const engine = Array.from({ length: 12 }, (_, i) => ({ loc: `https://example.com/questions/probe-${i}`, lastmod: '2026-10-30' }));
  const withEngine = (dir: string) => {
    fs.writeFileSync(path.join(dir, 'search-loop.config.json'), JSON.stringify({ base_url: 'https://example.com', output: { url_prefix: '/questions/' } }));
    return dir;
  };

  it('a day of engine pages published into refresh debt is still a HOLD, and the stale share is the guides alone', () => {
    const r = run(withEngine(fixture([...library, ...engine, { loc: 'https://example.com/questions', lastmod: '2026-10-30' }], locs)), '2026-10-30');
    expect(r.status).toBe(0);
    expect(r.report.status).toBe('HOLD');
    expect(r.report.urls).toBe(10);
    expect(r.report.new_since_last_run).toBe(0);
    expect(r.report.stale_pct).toBe(60);
  });

  it('without the engine config the same sitemap blocks, so the exclusion is what lets the engine publish', () => {
    const r = run(fixture([...library, ...engine], locs), '2026-10-30');
    expect(r.status).toBe(1);
    expect(r.report.blocking.join(' ')).toMatch(/published_into_refresh_debt/);
  });

  it('a new guide published into debt still blocks with the engine adopted', () => {
    const r = run(withEngine(fixture([...library, ...engine, { loc: 'https://example.com/guides/brand-new', lastmod: '2026-10-30' }], locs)), '2026-10-30');
    expect(r.status).toBe(1);
    expect(r.report.blocking.join(' ')).toMatch(/published_into_refresh_debt: 1 URL/);
  });
});

// The weekly cap and its dated exception (24 Dec 2026). Each case is a way the cap could be passed by accident.
describe('cadence gate: the weekly cap and a dated exception', () => {
  const fresh = (name: string) => ({ loc: `https://example.com/${name}`, lastmod: '2026-12-24' });
  const pages = [...Array.from({ length: 6 }, (_, i) => fresh(`old-${i}`)), fresh('one'), fresh('two'), fresh('three')];
  const known = pages.slice(0, 6).map((p) => p.loc);
  const capped = { ...POLICY, new_pages_per_week: 1 };
  const EXCEPTION = { date: '2026-12-24', reason: 'owner lifted the limit', paths: ['/one', '/two', '/three'] };
  const gate = (dated_exceptions: object[] | undefined, today = '2026-12-24') => {
    const dir = fixture(pages, known);
    fs.writeFileSync(path.join(dir, 'data/cadence/policy.json'), JSON.stringify({ ...capped, dated_exceptions }));
    return run(dir, today, ['--merge-gate']);
  };

  it('three new pages over a cap of one block', () => {
    const r = gate(undefined);
    expect(r.status).toBe(1);
    expect(r.report.blocking).toEqual([expect.stringContaining('weekly_cap: 3 URLs')]);
  });

  it('a dated, reasoned exception lets exactly its pages through and says so', () => {
    for (const today of ['2026-12-24', '2026-12-31']) {
      const r = gate([EXCEPTION], today);
      expect(r.status, today).toBe(0);
      expect(r.report.warnings).toContainEqual(expect.stringMatching(/^dated_exception: 3 new URL\(s\).+owner lifted the limit/));
    }
  });

  it('a page the exception does not name still counts against the cap', () => {
    const r = gate([{ ...EXCEPTION, paths: ['/one'] }]);
    expect(r.status).toBe(1);
    expect(r.report.blocking[0]).toContain('weekly_cap: 2 URLs');
  });

  it.each([
    ['a day before its date', EXCEPTION, '2026-12-23'],
    ['8 days after its date', EXCEPTION, '2027-01-01'],
    ['no reason', { ...EXCEPTION, reason: ' ' }, '2026-12-24'],
    ['no date', { ...EXCEPTION, date: undefined }, '2026-12-24'],
    ['an unreadable date', { ...EXCEPTION, date: 'blitz week' }, '2026-12-24'],
  ])('an exception with %s excuses nothing', (_what, entry, today) => {
    const r = gate([entry], today);
    expect(r.status).toBe(1);
    expect(r.report.blocking[0]).toContain('weekly_cap: 3 URLs');
  });

  it('the repo’s own policy keeps the cap at one a week, and each exception has a date, a reason and named pages', () => {
    const real = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/cadence/policy.json'), 'utf8'));
    expect(real.new_pages_per_week).toBe(1);
    for (const entry of real.dated_exceptions) {
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(entry.reason.length).toBeGreaterThan(20);
      expect(entry.paths.length).toBeGreaterThan(0);
    }
  });
});
