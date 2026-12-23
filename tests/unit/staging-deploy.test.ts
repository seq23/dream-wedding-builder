import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
// @ts-ignore -- plain .mjs scripts, no types
import { candidateVersion, greenFor, resolveSha, smoke, stagingBase } from '../../scripts/deploy/staging-lib.mjs';
// @ts-ignore
import { main as gate } from '../../scripts/deploy/staging-gate.mjs';
// @ts-ignore
import { main as release } from '../../scripts/deploy/staging-release.mjs';
// @ts-ignore
import { readWranglerConfig } from '../../scripts/check-live-cron.mjs';
import { stagingStop } from '../../lib/staging-guard';

// Staging-first deploys (docs/STAGING.md): production deploys only a commit that staging
// marked green after its TEST smoke, and staging can never hold a live Stripe key.

const SHA = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const dep = (message: string, version = 'v1', created_on = '2026-12-11T10:00:00Z') =>
  ({ annotations: { 'workers/message': message }, versions: [{ version_id: version, percentage: 100 }], created_on });
const quiet = { log: () => {}, error: () => {} };

describe('production gate (staging-gate.mjs)', () => {
  const run = (list: () => unknown, env: Record<string, string> = { WORKERS_CI_COMMIT_SHA: SHA }, argv: string[] = []) => {
    const error = vi.fn();
    const code = gate(argv, env, { list, gitHead: () => '', log: () => {}, error });
    return { code, said: error.mock.calls.flat().join(' ') };
  };
  it('lets production deploy a commit staging marked green', () => {
    expect(run(() => [dep(`STAGING_GREEN:${SHA}`)]).code).toBe(0);
  });
  it('refuses a commit that was never deployed to staging', () => {
    const r = run(() => []);
    expect(r.code).toBe(1);
    expect(r.said).toContain('NO_GREEN_STAGING');
  });
  it('refuses a commit whose staging candidate never went green (red smoke)', () => {
    expect(run(() => [dep(`STAGING_CANDIDATE:${SHA}`)]).code).toBe(1);
  });
  it('refuses when only a different commit is green', () => {
    expect(run(() => [dep(`STAGING_GREEN:${OTHER}`)]).code).toBe(1);
  });
  it('refuses when staging cannot be read (outage, bad token)', () => {
    const r = run(() => { throw new Error('Authentication error [code: 10000]'); });
    expect(r.code).toBe(1);
    expect(r.said).toContain('STAGING_UNREADABLE');
    expect(run(() => ({ not: 'a list' })).code).toBe(1);
  });
  it('refuses when the commit is unknown', () => {
    const r = run(() => [dep(`STAGING_GREEN:${SHA}`)], {});
    expect(r.code).toBe(1);
    expect(r.said).toContain('NO_SHA');
  });
  it('probe mode passes only when staging is readable', () => {
    expect(run(() => [], {}, ['--probe']).code).toBe(0);
    expect(run(() => { throw new Error('down'); }, {}, ['--probe']).code).toBe(1);
  });
});

describe('greenFor / candidateVersion / resolveSha', () => {
  it('matches the exact commit only', () => {
    expect(greenFor([dep(`STAGING_GREEN:${SHA}`)], SHA)).toBe(true);
    expect(greenFor([dep(`STAGING_GREEN:${SHA.slice(0, 12)}`)], SHA)).toBe(false);
    expect(greenFor([dep(`STAGING_GREEN:${SHA}`)], 'not-a-sha')).toBe(false);
  });
  it('picks the newest candidate version at 100%', () => {
    const list = [dep(`STAGING_CANDIDATE:${SHA}`, 'old', '2026-12-11T09:00:00Z'), dep(`STAGING_CANDIDATE:${SHA}`, 'new', '2026-12-11T11:00:00Z')];
    expect(candidateVersion(list, SHA)).toBe('new');
    expect(candidateVersion([dep(`STAGING_CANDIDATE:${OTHER}`)], SHA)).toBeNull();
  });
  it('reads the explicit sha first, then Workers Builds, then Actions', () => {
    expect(resolveSha({ STAGING_SHA: SHA, WORKERS_CI_COMMIT_SHA: OTHER })).toBe(SHA);
    expect(resolveSha({ WORKERS_CI_COMMIT_SHA: OTHER, GITHUB_SHA: SHA })).toBe(OTHER);
    expect(resolveSha({}, () => 'garbage')).toBeNull();
  });
});

type Reply = { status: number; headers?: Record<string, string>; body?: string };
const reply = (r: Reply) => new Response(r.body ?? '', { status: r.status, headers: r.headers });
const BASE = 'https://dream-wedding-builder-staging.seq-taylor.workers.dev';
function stagingFetch(over: Partial<Record<'page' | 'd1' | 'checkout', Reply | Error>> = {}) {
  const table: Record<string, Reply | Error> = {
    page: { status: 200, headers: { 'content-type': 'text/html', 'x-robots-tag': 'noindex, nofollow' }, body: '<html><title>Free wedding planner</title></html>' },
    d1: { status: 200, headers: { 'content-type': 'application/json' }, body: '{"status":"OK"}' },
    checkout: { status: 303, headers: { location: 'https://checkout.stripe.com/c/pay/cs_test_a1b2#x' } },
    ...over
  };
  return vi.fn(async (url: string) => {
    const key = url.endsWith('/api/health/delivery') ? 'd1' : url.endsWith('/api/checkout') ? 'checkout' : 'page';
    const r = table[key];
    if (r instanceof Error) throw r;
    return reply(r);
  });
}

describe('staging TEST smoke', () => {
  it('passes only when the page, D1 and a Stripe TEST checkout all answer', async () => {
    const r = await smoke(BASE, stagingFetch(), { waitMs: 0 });
    expect(r.ok).toBe(true);
    expect(r.checks.map((c: { name: string }) => c.name)).toEqual(['page', 'd1', 'stripe-test']);
  });
  it('fails on a LIVE checkout session', async () => {
    const r = await smoke(BASE, stagingFetch({ checkout: { status: 303, headers: { location: 'https://checkout.stripe.com/c/pay/cs_live_zz' } } }), { waitMs: 0 });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r.checks)).toContain('LIVE');
  });
  it('fails when checkout is not configured', async () => {
    expect((await smoke(BASE, stagingFetch({ checkout: { status: 503, body: '{}' } }), { waitMs: 0 })).ok).toBe(false);
  });
  it('fails (never passes) when staging is unreachable', async () => {
    const r = await smoke(BASE, stagingFetch({ page: new Error('fetch failed'), d1: new Error('fetch failed'), checkout: new Error('fetch failed') }), { waitMs: 0 });
    expect(r.ok).toBe(false);
    expect(r.checks.every((c: { ok: boolean }) => !c.ok)).toBe(true);
  });
  it('fails when D1 answers FAIL or the page is indexable', async () => {
    expect((await smoke(BASE, stagingFetch({ d1: { status: 503, body: '{"status":"FAIL"}' } }), { waitMs: 0, tries: 1 })).ok).toBe(false);
    expect((await smoke(BASE, stagingFetch({ page: { status: 200, headers: { 'content-type': 'text/html' }, body: '<title>x</title>' } }), { waitMs: 0 })).ok).toBe(false);
  });
  it('refuses to run against a production host (no live checkout can be made)', async () => {
    const f = stagingFetch();
    for (const host of ['https://weddingplannerfree.com', 'https://dream-wedding-builder.seq-taylor.workers.dev', 'http://dream-wedding-builder-staging.seq-taylor.workers.dev']) {
      expect(stagingBase(host)).toBeNull();
      expect((await smoke(host, f, { waitMs: 0 })).ok).toBe(false);
    }
    expect(f).not.toHaveBeenCalled();
  });
});

describe('staging release (staging-release.mjs)', () => {
  const deps = (smokeOk: boolean, listed = [dep(`STAGING_CANDIDATE:${SHA}`, 'v9')]) => {
    const calls: string[][] = [];
    const envs: Record<string, string>[] = [];
    return { calls, envs, d: { ...quiet, run: (cmd: string, args: string[], env: Record<string, string>) => { calls.push([cmd, ...args]); envs.push(env); }, list: () => listed, gitHead: () => '', base: () => BASE,
      smoke: async () => ({ ok: smokeOk, checks: [{ name: 'stripe-test', ok: smokeOk, detail: 'x' }] }) } };
  };
  it('migrates staging, deploys the candidate, smokes, then marks that version green', async () => {
    const { calls, d } = deps(true);
    expect(await release({ WORKERS_CI_COMMIT_SHA: SHA }, d)).toBe(0);
    expect(calls[0]).toContain('migrations');
    expect(calls[0]).toContain('dream-wedding-builder-staging');
    expect(calls[1]).toEqual(expect.arrayContaining(['deploy', '--env', 'staging', `STAGING_CANDIDATE:${SHA}`]));
    expect(calls[2]).toEqual(expect.arrayContaining(['versions', 'deploy', 'v9@100', '--env', 'staging', `STAGING_GREEN:${SHA}`]));
  });
  it('runs every staging command without the Workers Builds production name override', async () => {
    const { envs, d } = deps(true);
    const ci = { WORKERS_CI_COMMIT_SHA: SHA, WRANGLER_CI_OVERRIDE_NAME: 'dream-wedding-builder', WRANGLER_CI_MATCH_TAG: 'bac8', KEEP: 'x' };
    expect(await release(ci, d)).toBe(0);
    expect(envs).toHaveLength(3);
    for (const env of envs) {
      expect(env.WRANGLER_CI_OVERRIDE_NAME).toBeUndefined();
      expect(env.WRANGLER_CI_MATCH_TAG).toBeUndefined();
      expect(env.KEEP).toBe('x');
    }
  });
  it('never marks green after a red smoke', async () => {
    const { calls, d } = deps(false);
    expect(await release({ WORKERS_CI_COMMIT_SHA: SHA }, d)).toBe(1);
    expect(calls.some((c) => c.join(' ').includes('STAGING_GREEN'))).toBe(false);
  });
  it('stops when the staging deploy or migration fails', async () => {
    const { d } = deps(true);
    const failing = { ...d, run: () => { throw new Error('D1 migration failed'); } };
    expect(await release({ WORKERS_CI_COMMIT_SHA: SHA }, failing)).toBe(1);
  });
  it('stops when the candidate cannot be found', async () => {
    const { calls, d } = deps(true, []);
    expect(await release({ WORKERS_CI_COMMIT_SHA: SHA }, d)).toBe(1);
    expect(calls.some((c) => c.join(' ').includes('STAGING_GREEN'))).toBe(false);
  });
});

describe('deploy path wiring (package.json, wrangler.jsonc)', () => {
  const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts as Record<string, string>;
  it('production deploy runs staging release, then the gate, then production', () => {
    const steps = scripts.deploy.split('&&').map((s) => s.trim());
    const at = (needle: string) => steps.findIndex((s) => s.includes(needle));
    expect(at('staging-release.mjs')).toBeGreaterThan(at('opennextjs-cloudflare build'));
    expect(at('staging-gate.mjs')).toBeGreaterThan(at('staging-release.mjs'));
    expect(at('opennextjs-cloudflare deploy')).toBeGreaterThan(at('staging-gate.mjs'));
    expect(steps[at('staging-gate.mjs')]).not.toContain('--probe');
  });
  it('branch previews are versions of the staging Worker, never production', () => {
    expect(scripts.upload).toMatch(/env -u WRANGLER_CI_OVERRIDE_NAME -u WRANGLER_CI_MATCH_TAG opennextjs-cloudflare upload --env staging/);
  });
  it('staging is its own Worker, D1 and R2, Stripe TEST, no crons', () => {
    const config = readWranglerConfig();
    const staging = config.env.staging;
    expect(staging.name).not.toBe(config.name);
    expect(staging.d1_databases[0].database_id).not.toBe(config.d1_databases[0].database_id);
    const prodBuckets = config.r2_buckets.map((b: { bucket_name: string }) => b.bucket_name);
    for (const b of staging.r2_buckets) expect(prodBuckets).not.toContain(b.bucket_name);
    expect(staging.services[0].service).toBe(staging.name);
    expect(staging.vars.APP_ENV).toBe('staging');
    expect(staging.vars.STRIPE_MODE).toBe('test');
    // Plan sharing is on in staging only; switching it on in production is the owner's call.
    expect(staging.vars.APP_SHARING_ENABLED).toBe('true');
    expect(config.vars?.APP_SHARING_ENABLED).toBeUndefined();
    expect(staging.triggers.crons).toEqual([]);
    expect(staging.routes ?? []).toEqual([]);
    expect(Object.keys(staging.vars)).not.toContain('RESEND_API_KEY');
  });
});

describe('staging Worker refuses non-TEST Stripe keys (lib/staging-guard.ts)', () => {
  it('serves with a test key, or with no key', () => {
    expect(stagingStop({ APP_ENV: 'staging', STRIPE_MODE: 'test', STRIPE_SECRET_KEY: 'sk_test_x' })).toBeNull();
    expect(stagingStop({ APP_ENV: 'staging', STRIPE_MODE: 'test', STRIPE_SECRET_KEY: 'rk_test_x' })).toBeNull();
    expect(stagingStop({ APP_ENV: 'staging', STRIPE_MODE: 'test' })).toBeNull();
  });
  it('stops on a live key or live mode', () => {
    expect(stagingStop({ APP_ENV: 'staging', STRIPE_MODE: 'test', STRIPE_SECRET_KEY: 'sk_live_x' })).toBe('STAGING_STRIPE_NOT_TEST');
    expect(stagingStop({ APP_ENV: 'staging', STRIPE_MODE: 'test', STRIPE_SECRET_KEY: 'rk_live_x' })).toBe('STAGING_STRIPE_NOT_TEST');
    expect(stagingStop({ APP_ENV: 'staging', STRIPE_MODE: 'live', STRIPE_SECRET_KEY: 'sk_test_x' })).toBe('STAGING_STRIPE_NOT_TEST');
    expect(stagingStop({ APP_ENV: 'staging' })).toBe('STAGING_STRIPE_NOT_TEST');
  });
  it('leaves production alone', () => {
    expect(stagingStop({ STRIPE_MODE: 'live', STRIPE_SECRET_KEY: 'sk_live_x' })).toBeNull();
  });
  it('worker.ts checks it before serving anything', () => {
    const src = readFileSync('worker.ts', 'utf8');
    const fetchBody = src.slice(src.indexOf('fetch(request'));
    const refusal = fetchBody.indexOf('if (stop) return stagingStopResponse(stop);');
    expect(fetchBody.indexOf('const stop = stagingStop(')).toBeGreaterThan(-1);
    expect(refusal).toBeGreaterThan(fetchBody.indexOf('const stop = stagingStop('));
    expect(refusal).toBeLessThan(fetchBody.indexOf('serveWithEdgeCache('));
  });
});
