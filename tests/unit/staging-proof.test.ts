import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import worker from '../../worker';
import { RESEND_URL, resendFetch } from '../../lib/resend';
import { RUN_JOBS_PATH, JOB_NAMES, jobsToken, runStagingJobs } from '../../lib/staging-jobs';
import { sendDeliveryEmail } from '../../lib/delivery-email';
import { alertOwnerIfFailed } from '../../lib/delivery-alert';
import { sendSample } from '../../lib/nurture';
import * as proof from '../../scripts/deploy/staging-proof.mjs';
import { POST as stripeWebhook } from '../../app/api/stripe-webhook/route';
import { shareDb } from '../helpers/share-env';

const route = vi.hoisted(() => ({ env: {} as Record<string, unknown> }));
vi.mock('@/lib/cloudflare-runtime', () => ({ runtimeEnv: async () => route.env }));

const INBOX = 'test-inbox@example.com';
const HOST = 'https://dream-wedding-builder-staging.seq-taylor.workers.dev';
const staging = { APP_ENV: 'staging', STAGING_TEST_INBOX: INBOX };
const sent = () => vi.fn(async (_url: unknown, _init?: RequestInit) => new Response(JSON.stringify({ id: 'msg_1' }), { status: 200 }));
const mail = (extra: Record<string, unknown>) => ({ method: 'POST', body: JSON.stringify({ from: 'a@example.com', subject: 'Your plan', ...extra }) });
const bodyOf = (spy: ReturnType<typeof sent>, call = 0) => JSON.parse(String(spy.mock.calls[call][1]!.body));
/** The shared database double has no all(), and the free-sample jobs read their rows with it. */
const jobsDb = () => {
  const { db, raw } = shareDb();
  const withAll = <T extends object>(statement: T, sql: string, args: unknown[]) => ({ ...statement, all: async () => ({ results: raw.prepare(sql).all(...args as never[]) }) });
  const prepare = (sql: string) => ({ ...withAll(db.prepare(sql), sql, []), bind: (...args: unknown[]) => withAll(db.prepare(sql).bind(...args), sql, args) });
  return { raw, db: { ...db, prepare } };
};

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('staging email guard', () => {
  it('leaves production mail exactly as written', async () => {
    const spy = sent();
    const init = mail({ to: ['buyer@example.org'] });
    await resendFetch({}, init, spy as unknown as typeof fetch);
    expect(spy).toHaveBeenCalledWith(RESEND_URL, init);
  });

  it('sends to the test inbox only, marked TEST', async () => {
    const spy = sent();
    const res = await resendFetch(staging, mail({ to: [INBOX.toUpperCase()] }), spy as unknown as typeof fetch);
    expect(res.status).toBe(200);
    expect(bodyOf(spy).subject).toBe('TEST: Your plan');
  });

  it.each([
    ['another recipient', staging, mail({ to: ['buyer@example.org'] })],
    ['a second recipient', staging, mail({ to: [INBOX, 'buyer@example.org'] })],
    ['a copy to someone else', staging, mail({ to: [INBOX], cc: 'buyer@example.org' })],
    ['a blind copy to someone else', staging, mail({ to: [INBOX], bcc: ['buyer@example.org'] })],
    ['no recipient', staging, mail({})],
    ['a body it cannot read', staging, { method: 'POST', body: 'not json' }],
    ['no test inbox set', { APP_ENV: 'staging' }, mail({ to: [INBOX] })]
  ])('refuses %s without calling Resend', async (_name, env, init) => {
    const spy = sent();
    const res = await resendFetch(env, init, spy as unknown as typeof fetch);
    expect(res.status).toBe(403);
    expect(spy).not.toHaveBeenCalled();
  });

  it('is the only way the app reaches Resend', () => {
    const files = ['app', 'lib', 'components']
      .flatMap(dir => readdirSync(dir, { recursive: true, encoding: 'utf8' }).map(f => `${dir}/${f}`))
      .concat('worker.ts')
      .filter(f => /\.(ts|tsx)$/.test(f));
    expect(files.length).toBeGreaterThan(50);
    expect(files.filter(f => readFileSync(f, 'utf8').includes('api.resend.com'))).toEqual(['lib/resend.ts']);
  });

  it('holds for the delivery email, the owner alert and the free sample', async () => {
    const spy = sent();
    const fetchImpl = spy as unknown as typeof fetch;
    const env = { ...staging, DB: jobsDb().db as never, RESEND_API_KEY: 're_test', DOWNLOAD_SIGNING_SECRET: 's' };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(sendDeliveryEmail(env, 'o1', 'buyer@example.org', 'Plan', `${HOST}/api/download/x`, fetchImpl)).rejects.toThrow();
    const alert = await alertOwnerIfFailed(env, null, 'boom', fetchImpl);
    expect(alert.status).toBe('FAILED');
    const sample = await sendSample(env as never, 'bride@example.org', fetchImpl);
    expect(sample.status).toBe('FAILED');
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('staging timed jobs', () => {
  const env = (extra: Record<string, unknown> = {}) => ({
    APP_ENV: 'staging', STRIPE_MODE: 'test', STRIPE_SECRET_KEY: 'sk_test_x', ADMIN_SESSION_SECRET: 'admin',
    RESEND_API_KEY: 're_test', DOWNLOAD_SIGNING_SECRET: 's', STAGING_TEST_INBOX: INBOX, DB: jobsDb().db, ...extra
  });
  const call = async (e: Record<string, unknown>, init: RequestInit = { method: 'POST', headers: { authorization: `Bearer ${jobsToken('admin')}` } }) => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await worker.fetch(new Request(`${HOST}${RUN_JOBS_PATH}`, init), e as never, { waitUntil: () => {} });
    return { status: res.status, json: await res.json().catch(() => null) as { jobs?: { job: string; ok: boolean; detail: string }[] } | null };
  };

  it('runs every job through the Worker and reports each one', async () => {
    const r = await call(env());
    expect(r.json!.jobs!.filter(j => !j.ok)).toEqual([]);
    expect(r.status).toBe(200);
    expect(r.json!.jobs!.map(j => j.job)).toEqual([...JOB_NAMES]);
  });

  it('fails the run when a job stops', async () => {
    const r = await call(env({ RESEND_API_KEY: undefined }));
    expect(r.status).toBe(500);
    expect(r.json!.jobs!.filter(j => !j.ok).map(j => j.job)).toEqual(['nurture-email']);
  });

  it('never passes a job that did not report', async () => {
    const res = await runStagingJobs(
      new Request(`${HOST}${RUN_JOBS_PATH}`, { method: 'POST', headers: { authorization: `Bearer ${jobsToken('admin')}` } }),
      { APP_ENV: 'staging', ADMIN_SESSION_SECRET: 'admin' },
      async waitUntil => { waitUntil(Promise.resolve({ job: 'share-purge', ok: true, detail: 'ran' })); waitUntil(Promise.reject(new Error('x'))); }
    );
    const json = await res.json() as { status: string; jobs: { ok: boolean }[] };
    expect(res.status).toBe(500);
    expect(json.status).toBe('FAIL');
    expect(json.jobs.filter(j => j.ok)).toHaveLength(1);
  });

  it.each([
    ['no token', { method: 'POST' }, {}, 401],
    ['a wrong token', { method: 'POST', headers: { authorization: `Bearer ${jobsToken('other')}` } }, {}, 401],
    ['a GET', { method: 'GET' }, {}, 405],
    ['no secret on staging', { method: 'POST' }, { ADMIN_SESSION_SECRET: undefined }, 503],
    ['a live Stripe key', { method: 'POST', headers: { authorization: `Bearer ${jobsToken('admin')}` } }, { STRIPE_SECRET_KEY: 'sk_live_x' }, 503]
  ] as const)('refuses %s', async (_name, init, extra, status) => {
    expect((await call(env(extra), init as RequestInit)).status).toBe(status);
  });

  it('does not exist in production', async () => {
    const r = await call(env({ APP_ENV: undefined }));
    expect(r.status).toBe(404);
    expect(r.json).toBeNull();
  });
});

describe('npm run prove:staging', () => {
  const smokeImpl = async () => ({ ok: true, checks: [{ name: 'page', ok: true, detail: 'HTTP 200' }, { name: 'stripe-test', ok: true, detail: 'cs_test_' }] });
  const keys = { DW_STAGING_ADMIN_SESSION_SECRET: 'admin', DW_STAGING_STRIPE_WEBHOOK_SECRET: 'whsec_test', DW_STAGING_TEST_INBOX: INBOX };

  /** A staging host made of the real Worker entry and the real Stripe webhook route. */
  const host = (workerExtra: Record<string, unknown> = {}) => {
    const { db, raw } = jobsDb();
    const env = {
      ...staging, STRIPE_MODE: 'test', STRIPE_SECRET_KEY: 'sk_test_x', ADMIN_SESSION_SECRET: 'admin',
      RESEND_API_KEY: 're_test', DOWNLOAD_SIGNING_SECRET: 's', DB: db, ...workerExtra
    };
    route.env = env;
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'whsec_test');
    vi.stubEnv('APP_BASE_URL', HOST);
    const resend = sent();
    vi.stubGlobal('fetch', resend);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchImpl = (async (url: string, init: RequestInit) => url.endsWith('/api/stripe-webhook')
      ? stripeWebhook(new NextRequest(url, { method: 'POST', headers: init.headers, body: init.body as string }))
      : worker.fetch(new Request(url, init), env as never, { waitUntil: () => {} })) as unknown as typeof fetch;
    const mark = (run: string) => { raw.exec(proof.markTestSql(run)); };
    return { raw, resend, run: (processEnv: Record<string, string>) => proof.prove(processEnv, { base: HOST, fetchImpl, smokeImpl, mark, run: 'abc123' }) };
  };
  const states = (lines: { name: string; state: string }[], state: string) => lines.filter(l => l.state === state).map(l => l.name);

  it('proves payment, one TEST email and every job, and marks its order a test', async () => {
    const h = host();
    const lines = await h.run(keys);
    expect(lines.filter((l: { state: string }) => l.state !== 'PROVEN')).toEqual([]);
    expect(proof.exitCode(lines)).toBe(0);
    expect(h.resend).toHaveBeenCalledTimes(1);
    expect(bodyOf(h.resend).to).toEqual([INBOX]);
    expect(bodyOf(h.resend).subject).toMatch(/^TEST: /);
    expect(h.raw.prepare('SELECT payment_status, status FROM orders').all()).toEqual([expect.objectContaining({ payment_status: 'test', status: 'TEST' })]);
  });

  it('asks for keys, posts no payment and exits 2 when the owner has given none', async () => {
    const h = host({ RESEND_API_KEY: undefined });
    const lines = await h.run({ DW_STAGING_ADMIN_SESSION_SECRET: 'admin' });
    expect(states(lines, 'FAILED')).toEqual([]);
    expect(states(lines, 'NEEDS KEY')).toEqual(['job nurture-email', 'test payment and its TEST email']);
    expect(proof.exitCode(lines)).toBe(2);
    expect(h.raw.prepare('SELECT COUNT(*) AS n FROM orders').get()).toEqual(expect.objectContaining({ n: 0 }));
  });

  it('is not proven without the jobs secret', async () => {
    const lines = await host().run({});
    expect(states(lines, 'NEEDS KEY')).toEqual(['timed jobs', 'test payment and its TEST email']);
    expect(proof.exitCode(lines)).toBe(2);
  });

  it('fails when the payment is refused', async () => {
    const h = host();
    const lines = await h.run({ ...keys, DW_STAGING_STRIPE_WEBHOOK_SECRET: 'whsec_wrong' });
    expect(states(lines, 'FAILED')).toEqual(['test payment and its TEST email']);
    expect(proof.exitCode(lines)).toBe(1);
    expect(h.resend).not.toHaveBeenCalled();
  });

  it('fails when the order could not be marked a test', async () => {
    host();
    const lines = await proof.prove(keys, {
      base: HOST, smokeImpl, run: 'abc123', mark: () => { throw new Error('wrangler down'); },
      fetchImpl: (async () => new Response(JSON.stringify({ received: true }), { status: 200 })) as unknown as typeof fetch
    });
    expect(states(lines, 'FAILED')).toContain('test order marked as a test');
    expect(proof.exitCode(lines)).toBe(1);
  });

  it('asks nothing of any host that is not staging', async () => {
    const fetchImpl = vi.fn();
    const lines = await proof.prove(keys, { base: 'https://weddingplannerfree.com', fetchImpl: fetchImpl as unknown as typeof fetch, smokeImpl });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(proof.exitCode(lines)).toBe(1);
  });

  it('expects the jobs the Worker runs, with the token the Worker accepts', () => {
    expect(proof.JOB_NAMES).toEqual([...JOB_NAMES]);
    expect(proof.jobsToken('k')).toBe(jobsToken('k'));
  });
});
