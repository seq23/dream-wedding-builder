// The weekly entity watch's decisions, driven with fixed fetch results: no network.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs module with no type declarations
import { classify, heal } from '../../scripts/entity/entity_watch_lib.mjs';
import { jsonForScript } from '../../scripts/lib/safe-parse.mjs';

const PIN = 'https://www.pinterest.com/example/';
const IG = 'https://www.instagram.com/example/';
const FB = 'https://www.facebook.com/example';
const fixture = () => ({
  brand: { '@id': 'https://a.com/#organization', sameAs: [PIN, FB], profiles_pending: [IG] },
  sites: { 'a.com': { '@id': 'https://a.com/#site', sameAs: [], profiles_pending: [] }, 'b.com': { '@id': 'https://b.com/#site', sameAs: [], profiles_pending: [] } }
});

describe('classify', () => {
  it('resolving server-rendered profile that names our host is ok', () => { expect(classify(PIN, { status: 200, body: '<a href="https://a.com/">' }, ['a.com', 'b.com'])).toBe('ok'); });
  it('resolving profile that never names our host is a missing link-back', () => { expect(classify(PIN, { status: 200, body: 'nothing' }, ['a.com'])).toBe('missing_linkback'); });
  it('a JS-rendered platform is unverifiable, never ok', () => { expect(classify(IG, { status: 200, body: 'a.com' }, ['a.com'])).toBe('unverifiable'); });
  it('404 and 410 are dead', () => { expect(classify(PIN, { status: 404, body: '' }, ['a.com'])).toBe('dead'); expect(classify(PIN, { status: 410, body: '' }, ['a.com'])).toBe('dead'); });
  it('a bot wall, a 5xx or a network error is unreachable, not dead', () => {
    for (const status of [403, 429, 500, null]) expect(classify(PIN, { status, body: '' }, ['a.com'])).toBe('unreachable');
  });
  it('a sign-in wall (401/403/429) on a JS-rendered platform is walled, never ok or unreachable', () => {
    for (const status of [401, 403, 429]) expect(classify(IG, { status, body: '' }, ['a.com'])).toBe('walled');
  });
  it('a 5xx or a network error on a JS-rendered platform is still unreachable', () => {
    for (const status of [500, 503, null]) expect(classify(IG, { status, body: '' }, ['a.com'])).toBe('unreachable');
  });
});

describe('heal', () => {
  it('removes a dead profile, promotes a pending one that resolves, names a stop for a missing link-back', () => {
    const results = new Map([[PIN, 'dead'], [FB, 'missing_linkback'], [IG, 'unverifiable']]);
    const out = heal(fixture(), results);
    expect(out.entity.brand.sameAs).toEqual([FB, IG]);
    expect(out.entity.brand.profiles_pending).toEqual([]);
    expect(out.removed).toEqual([{ key: 'brand', url: PIN }]);
    expect(out.promoted.map((item: { url: string }) => item.url)).toEqual([IG]);
    expect(out.stops).toHaveLength(1);
    expect(out.stops[0].url).toBe(FB);
    expect(out.stops[0].field).toMatch(/Facebook Page/);
    expect(out.changed).toBe(true);
  });
  it('keeps an unreachable profile and a still-pending one exactly where they are', () => {
    const out = heal(fixture(), new Map([[PIN, 'unreachable'], [FB, 'ok'], [IG, 'dead']]));
    expect(out.entity.brand.sameAs).toEqual([PIN, FB]);
    expect(out.entity.brand.profiles_pending).toEqual([IG]);
    expect(out.unreachable).toHaveLength(1);
    expect(out.changed).toBe(false);
  });
  it('a walled profile stays in sameAs, a walled pending one is never promoted, and neither is unreachable', () => {
    const entity = fixture();
    entity.brand.sameAs.push('https://www.tiktok.com/@example');
    const out = heal(entity, new Map([[PIN, 'ok'], [FB, 'ok'], [IG, 'walled'], ['https://www.tiktok.com/@example', 'walled']]));
    expect(out.entity.brand.sameAs).toEqual([PIN, FB, 'https://www.tiktok.com/@example']);
    expect(out.entity.brand.profiles_pending).toEqual([IG]);
    expect(out.walled).toEqual([{ key: 'brand', url: 'https://www.tiktok.com/@example' }]);
    expect(out.unreachable).toEqual([]);
    expect(out.promoted).toEqual([]);
    expect(out.changed).toBe(false);
  });
});

// The real script, end to end, with fetch answered per host (no network): the 4 Dec 2026
// red was Instagram answering every GitHub runner 429 while the other profiles were fine.
describe('entity_backlink_watch.mjs (real script)', () => {
  const SCRIPT = path.resolve('scripts/entity/entity_backlink_watch.mjs');
  function run(statuses: Record<string, number>) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'entity-watch-'));
    fs.mkdirSync(path.join(dir, 'data/seo'), { recursive: true });
    const entity = {
      brand: { sameAs: [PIN, 'https://www.instagram.com/dreamweddingbuilder/'], profiles_pending: [] },
      sites: { 'a.com': { sameAs: [], profiles_pending: [] } }
    };
    fs.writeFileSync(path.join(dir, 'data/seo/entity.json'), JSON.stringify(entity));
    const stub = `globalThis.fetch = async (url) => { const host = new URL(url).hostname; const status = ${jsonForScript(statuses)}[host] ?? 200; return new Response(status === 200 ? '<a href="https://a.com/">' : '', { status }); };`;
    const out = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(stub)}`, SCRIPT], { cwd: dir, encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: '' } });
    const report = JSON.parse(fs.readFileSync(path.join(dir, 'reports/entity/backlink_watch.json'), 'utf8'));
    return { code: out.status, stdout: out.stdout, report };
  }
  it('Instagram 429 with every other profile fine exits 0 and names the hand check', () => {
    const { code, stdout, report } = run({ 'www.instagram.com': 429 });
    expect(code).toBe(0);
    expect(stdout).toContain('NOT CHECKED (brand): https://www.instagram.com/dreamweddingbuilder/');
    expect(stdout).toContain('Hand check: open https://www.instagram.com/dreamweddingbuilder/ signed in and confirm the profile\'s link is https://a.com/.');
    expect(report.walled).toHaveLength(1);
    expect(report.unreachable).toEqual([]);
  });
  it('a server-rendered profile behind a 429 is still unreachable and exits 2', () => {
    const { code, stdout } = run({ 'www.instagram.com': 429, 'www.pinterest.com': 429 });
    expect(code).toBe(2);
    expect(stdout).toContain('UNREACHABLE (brand): ' + PIN);
  });
  it('Instagram failing with a 5xx is unreachable and exits 2', () => {
    const { code } = run({ 'www.instagram.com': 502 });
    expect(code).toBe(2);
  });
});
