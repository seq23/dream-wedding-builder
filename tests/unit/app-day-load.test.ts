import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { planShare } from '@/lib/plan-share';
import { revenueCat, shareDb, shareEnv } from '../helpers/share-env';
// @ts-expect-error standalone Node CLI also exports the replay for regression coverage
import { previewOrigin, proveLimits, replayAppDay, seedSql, testShare } from '../../scripts/load/app-day.mjs';

const origin = 'https://app-load-isolated.example.workers.dev';

function staging() {
  const { raw, db } = shareDb();
  const rc = revenueCat();
  let now = Date.parse('2026-11-11T06:00:00Z');
  const state = { corrupt: false, leak: false };
  const fetcher = async (url: string, init: RequestInit) => {
    const headers = { ...init.headers as Record<string, string>, 'cf-connecting-ip': '203.0.113.1' };
    const result = await planShare(new Request(url, { ...init, headers }), shareEnv(db), rc.upstream, now);
    if (state.corrupt && init.method === 'GET' && result.status === 200) return Response.json({ ciphertext: 'damaged', revision: 1 });
    if (state.leak && result.status === 404) raw.exec('UPDATE app_share_capacity SET requests = requests + 1');
    return result;
  };
  const count = () => raw.prepare('SELECT COUNT(*) AS n FROM app_plan_shares').get()?.n;
  const seed = () => { const shares = [testShare(), testShare()]; raw.exec(seedSql(shares, now)); return shares; };
  return { raw, state, seed, count, options: { origin, fetcher, pause: async (ms: number) => { now += ms; } } };
}

it('replays one job of the day through the real handler and SQL, detects read corruption, and cleans up', async () => {
  const { raw, state, seed, count, options } = staging();
  try {
    const done = await replayAppDay({ ...options, shares: seed() });
    expect(done).toMatchObject({ opens: 375, writes: 125 });
    expect(done.unchanged).toBeGreaterThan(0);
    expect(done.unchanged).toBeLessThan(375);
    expect(count()).toBe(0);
    state.corrupt = true;
    const shares = seed();
    await expect(replayAppDay({ ...options, shares })).rejects.toThrow('Plan read lost content or revision');
    expect(count()).toBe(1); // the first share was stopped, the second never started
    expect(() => previewOrigin('https://weddingplannerfree.com')).toThrow();
    expect(() => previewOrigin('https://example.workers.dev@weddingchecklistpdf.com')).toThrow();
  } finally { raw.close(); }
}, 30000);

it('proves the limits, and fails when a refused request spends the daily allowance', async () => {
  const { raw, state, count, options } = staging();
  const query = async (sql: string) => sql.startsWith('SELECT') ? raw.prepare(sql).all() : raw.exec(sql);
  try {
    expect(await proveLimits({ ...options, share: testShare(), query })).toMatchObject({ stopAtCeiling: 200 });
    expect(count()).toBe(0);
    state.leak = true;
    await expect(proveLimits({ ...options, share: testShare(), query })).rejects.toThrow('moved the daily counter');
    expect(count()).toBe(0);
  } finally { raw.close(); }
});

it('refuses a failed free path and reports a missing preview instead of passing with no work', async () => {
  const { spawnSync } = await import('node:child_process');
  const env = { ...process.env };
  delete env.APP_LOAD_PREVIEW_ORIGIN;
  const result = spawnSync(process.execPath, ['scripts/load/app-day.mjs', 'replay'], { env, encoding: 'utf8' });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('NAMED STOP [APP_DAY_LOAD_FAILED]');
  await expect(replayAppDay({
    origin, shares: [testShare()], pause: async () => {},
    fetcher: async () => Response.json({}, { status: 429 }),
  })).rejects.toThrow('Expected 200, received 429');
});

it('gives the Cloudflare token to the load script steps only, never to npm ci', () => {
  const workflow = readFileSync('.github/workflows/app-day-load.yml', 'utf8');
  expect(workflow.split('\njobs:')[0]).not.toContain('secrets.');
  const withToken = workflow.split(/\n      - /).filter(step => step.includes('secrets.CLOUDFLARE_API_TOKEN'));
  expect(withToken.map(step => step.split('\n')[0])).toEqual(['rows', 'replay', 'prove'].map(name => `run: node scripts/load/app-day.mjs ${name}`));
  expect(workflow.match(/secrets\.CLOUDFLARE_API_TOKEN/g)).toHaveLength(3);
});
