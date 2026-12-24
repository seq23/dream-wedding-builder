#!/usr/bin/env node
// Proves test payments, test emails and timed jobs on the staging copy (docs/STAGING.md):
//   npm run prove:staging
// Each line is PROVEN, NEEDS KEY (which key, from whom) or FAILED. Exit 0 only when every
// line is PROVEN, 1 on any FAILED, 2 when what is left waits on a key. Nothing here ever
// talks to production: the host must be a staging workers.dev host.
//
// Keys it reads from the environment (all optional; a missing one is NEEDS KEY, never a pass):
//   DW_STAGING_ADMIN_SESSION_SECRET   runs the timed jobs
//   DW_STAGING_STRIPE_WEBHOOK_SECRET  signs a TEST "payment completed" message
//   DW_STAGING_TEST_INBOX             the one address a TEST email may reach
import { execFileSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { readWranglerConfig } from '../check-live-cron.mjs';
import { smoke, stagingBase, stagingChildEnv, SMOKE_SKU, STAGING_D1 } from './staging-lib.mjs';

export const JOB_NAMES = ['share-purge', 'review-purge', 'web-unlock-purge', 'closeout-purge', 'answer-cache-purge', 'nurture-email', 'delivery-retry'];

export const jobsToken = (secret) => createHmac('sha256', secret).update('staging-run-jobs').digest('hex');

export function stripeSignature(raw, secret, now = Date.now()) {
  const t = Math.floor(now / 1000);
  return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;
}

export const testPayment = (run, inbox) => JSON.stringify({
  id: `evt_test_proof_${run}`,
  type: 'checkout.session.completed',
  data: { object: {
    id: `cs_test_proof_${run}`, payment_status: 'paid', amount_total: 0, currency: 'usd',
    metadata: { sku: SMOKE_SKU }, customer_details: { email: inbox }
  } }
});

/** The test order is marked so it is never counted, retried or asked for a review. */
export const markTestSql = (run) => {
  if (!/^[0-9a-f]+$/.test(run)) throw new Error('bad run id');
  return `UPDATE orders SET payment_status='test', status='TEST' WHERE stripe_session_id='cs_test_proof_${run}'`;
};

const markWithWrangler = (run, env = process.env) => execFileSync('npx',
  ['wrangler', 'd1', 'execute', STAGING_D1, '--env', 'staging', '--remote', '--yes', '--command', markTestSql(run)],
  { stdio: 'pipe', env: stagingChildEnv(env) });

export async function prove(env, {
  base, fetchImpl = fetch, smokeImpl = smoke, mark = markWithWrangler,
  run = randomBytes(8).toString('hex'), waitMs = 5000
} = {}) {
  const lines = [];
  const say = (name, state, detail) => lines.push({ name, state, detail });
  const host = stagingBase(base);
  if (!host) {
    say('host', 'FAILED', `REFUSED: ${base} is not a staging workers.dev host; nothing was requested`);
    return lines;
  }
  const call = async (path, init) => {
    try {
      const res = await fetchImpl(`${host}${path}`, { ...init, redirect: 'manual', signal: AbortSignal.timeout(60000) });
      return { status: res.status, json: await res.json().catch(() => null) };
    } catch (error) {
      return { status: 0, json: null, error: error instanceof Error ? error.message : String(error) };
    }
  };

  // 1. The page, the database, and a checkout that opens in Stripe TEST mode.
  const smoked = await smokeImpl(host, fetchImpl, { waitMs });
  for (const c of smoked.checks) say(c.name === 'stripe-test' ? 'test checkout opens' : `copy is up (${c.name})`, c.ok ? 'PROVEN' : 'FAILED', c.detail);
  if (!smoked.checks.length) say('copy is up', 'FAILED', 'no check ran');

  const forged = await call('/api/stripe-webhook', {
    method: 'POST', headers: { 'stripe-signature': stripeSignature('{}', 'not-the-secret') }, body: '{}'
  });
  say('a forged payment is refused', forged.status === 400 ? 'PROVEN' : 'FAILED', `HTTP ${forged.status || forged.error}`);

  // 2. The timed jobs (staging has no cron).
  const noToken = await call('/__staging/run-jobs', { method: 'POST' });
  say('jobs refuse a stranger', noToken.status === 401 ? 'PROVEN' : 'FAILED', `HTTP ${noToken.status || noToken.error}`);
  let canEmail = false;
  if (!env.DW_STAGING_ADMIN_SESSION_SECRET) {
    say('timed jobs', 'NEEDS KEY', 'DW_STAGING_ADMIN_SESSION_SECRET (in the vault)');
  } else {
    const ran = await call('/__staging/run-jobs', { method: 'POST', headers: { authorization: `Bearer ${jobsToken(env.DW_STAGING_ADMIN_SESSION_SECRET)}` } });
    for (const name of JOB_NAMES) {
      const job = ran.json?.jobs?.find((j) => j.job === name);
      if (!job) say(`job ${name}`, 'FAILED', `not reported (HTTP ${ran.status || ran.error})`);
      else if (job.ok === true) say(`job ${name}`, 'PROVEN', job.detail);
      else if (String(job.detail).includes('NO_RESEND_KEY')) say(`job ${name}`, 'NEEDS KEY', 'a Resend key as RESEND_API_KEY on the staging Worker, from the owner');
      else say(`job ${name}`, 'FAILED', job.detail);
    }
    // The job that emails ran to the end only when a key is set.
    canEmail = ran.json?.jobs?.some((j) => j.job === 'nurture-email' && j.ok === true) ?? false;
  }

  // 3. A TEST payment and its delivery email. Posted only when an email can go out:
  // a paid order with no email would turn staging unhealthy and hold up production.
  const missing = [
    !env.DW_STAGING_STRIPE_WEBHOOK_SECRET && 'the Stripe TEST webhook signing secret from the owner (STRIPE_WEBHOOK_SECRET on staging, DW_STAGING_STRIPE_WEBHOOK_SECRET here)',
    !env.DW_STAGING_TEST_INBOX && 'the test inbox (STAGING_TEST_INBOX on staging, DW_STAGING_TEST_INBOX here)',
    !canEmail && 'a working email job (a Resend key on staging and the jobs secret here)'
  ].filter(Boolean);
  if (missing.length) {
    say('test payment and its TEST email', 'NEEDS KEY', missing.join('; '));
    return lines;
  }
  const raw = testPayment(run, env.DW_STAGING_TEST_INBOX);
  const pay = () => call('/api/stripe-webhook', {
    method: 'POST', headers: { 'stripe-signature': stripeSignature(raw, env.DW_STAGING_STRIPE_WEBHOOK_SECRET) }, body: raw
  });
  try {
    const first = await pay();
    const paid = first.status === 200 && first.json?.received === true && !first.json?.duplicate && !first.json?.ignored;
    say('test payment and its TEST email', paid ? 'PROVEN' : 'FAILED',
      paid ? `order stored, delivery email accepted for the test inbox (cs_test_proof_${run})` : `HTTP ${first.status || first.error}`);
    if (paid) {
      const again = await pay();
      say('the same payment twice is one order', again.json?.duplicate === true ? 'PROVEN' : 'FAILED', `HTTP ${again.status || again.error}`);
    }
  } finally {
    try {
      mark(run, env);
      say('test order marked as a test', 'PROVEN', `cs_test_proof_${run}`);
    } catch (error) {
      say('test order marked as a test', 'FAILED', `run by hand on ${STAGING_D1}: ${markTestSql(run)} (${String(error instanceof Error ? error.message : error).split('\n')[0]})`);
    }
  }
  return lines;
}

export const exitCode = (lines) =>
  !lines.length || lines.some((l) => l.state === 'FAILED') ? 1 : lines.some((l) => l.state !== 'PROVEN') ? 2 : 0;

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const lines = await prove(process.env, { base: process.argv[2] || readWranglerConfig().env?.staging?.vars?.APP_BASE_URL });
  for (const l of lines) console.log(`${l.state.padEnd(9)} ${l.name}: ${l.detail}`);
  const code = exitCode(lines);
  console.log(code === 0 ? 'OUTPUT staging proven' : code === 2 ? 'NAMED STOP [STAGING_PROOF_NEEDS_KEY] the rest waits on the keys above' : 'NAMED STOP [STAGING_PROOF_FAILED]');
  process.exit(code);
}
