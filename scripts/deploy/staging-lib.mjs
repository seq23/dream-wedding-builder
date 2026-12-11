// Shared pieces of the staging-first deploy (docs/STAGING.md). Pure functions only:
// the CLIs (staging-release.mjs, staging-gate.mjs) inject wrangler and fetch, so every
// refusal here is tested without a network (tests/unit/staging-deploy.test.ts).

export const STAGING_WORKER = 'dream-wedding-builder-staging';
export const STAGING_D1 = 'dream-wedding-builder-staging';
export const CANDIDATE = 'STAGING_CANDIDATE';
export const GREEN = 'STAGING_GREEN';
// One product with a Stripe TEST price on staging (wrangler.jsonc env.staging vars).
export const SMOKE_SKU = 'DWB-CHECKLIST-001';

const SHA = /^[0-9a-f]{40}$/;

// Workers Builds sets these so every wrangler call in the build targets the Worker the
// build belongs to: PRODUCTION. Left in place, `--env staging` would deploy the staging
// build, with staging bindings, onto the production Worker (seen in the PR #324 preview
// build log: "Overriding using the CI provided Worker name"). Every staging command runs
// without them.
export const CI_NAME_OVERRIDES = ['WRANGLER_CI_OVERRIDE_NAME', 'WRANGLER_CI_MATCH_TAG'];
export function stagingChildEnv(env) {
  const out = { ...env, CI: '1' };
  for (const key of CI_NAME_OVERRIDES) delete out[key];
  return out;
}

/** The commit being released: an explicit STAGING_SHA, then Workers Builds, then Actions, then git. */
export function resolveSha(env, gitHead = () => '') {
  const raw = String(env.STAGING_SHA || env.WORKERS_CI_COMMIT_SHA || env.GITHUB_SHA || gitHead() || '').trim().toLowerCase();
  return SHA.test(raw) ? raw : null;
}

// Deployment messages carry no spaces: OpenNext passes them through a shell string.
export const candidateMessage = (sha) => `${CANDIDATE}:${sha}`;
export const greenMessage = (sha) => `${GREEN}:${sha}`;

const messageOf = (deployment) => deployment?.annotations?.['workers/message'];

function asList(deployments) {
  if (!Array.isArray(deployments)) throw new Error('staging deployments could not be read as a list');
  return deployments;
}

/** True only when staging holds a deployment marked green for exactly this commit. */
export function greenFor(deployments, sha) {
  if (!sha || !SHA.test(sha)) return false;
  return asList(deployments).some((d) => messageOf(d) === greenMessage(sha));
}

/** The version the candidate deploy of this commit put live on staging (newest first), or null. */
export function candidateVersion(deployments, sha) {
  const list = asList(deployments).filter((d) => messageOf(d) === candidateMessage(sha));
  const newest = list.sort((a, b) => String(b.created_on).localeCompare(String(a.created_on)))[0];
  const versions = newest?.versions ?? [];
  return versions.length === 1 && versions[0].percentage === 100 ? versions[0].version_id : null;
}

/** Smoke runs only against a staging host on workers.dev: never a production domain. */
export function stagingBase(raw) {
  let url;
  try { url = new URL(String(raw)); } catch { return null; }
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.workers.dev') || !url.hostname.includes('staging')) return null;
  return url.origin;
}

async function attempt(fetchImpl, url, init, tries, waitMs) {
  let last = 'not tried';
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetchImpl(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(20000) });
      if (res.status < 500) return { res };
      last = `HTTP ${res.status}`;
    } catch (error) {
      last = `unreachable (${error instanceof Error ? error.message : String(error)})`;
    }
    if (i < tries - 1 && waitMs) await new Promise((r) => setTimeout(r, waitMs));
  }
  return { error: last };
}

/**
 * The TEST smoke on staging. Every check must positively pass; an unreachable host, a
 * 5xx, or anything unexpected is a failure, never a pass.
 */
export async function smoke(rawBase, fetchImpl = fetch, { tries = 3, waitMs = 5000 } = {}) {
  const base = stagingBase(rawBase);
  if (!base) return { ok: false, checks: [{ name: 'host', ok: false, detail: `REFUSED: ${rawBase} is not a staging workers.dev host` }] };
  const checks = [];

  const page = await attempt(fetchImpl, `${base}/`, { method: 'GET' }, tries, waitMs);
  if (page.error) checks.push({ name: 'page', ok: false, detail: page.error });
  else {
    const robots = page.res.headers.get('x-robots-tag') || '';
    const type = page.res.headers.get('content-type') || '';
    const body = await page.res.text();
    const ok = page.res.status === 200 && type.includes('text/html') && /<title>[^<]+<\/title>/.test(body) && robots.includes('noindex');
    checks.push({ name: 'page', ok, detail: `HTTP ${page.res.status}, ${type || 'no type'}, robots "${robots}"` });
  }

  const db = await attempt(fetchImpl, `${base}/api/health/delivery`, { method: 'GET' }, tries, waitMs);
  if (db.error) checks.push({ name: 'd1', ok: false, detail: db.error });
  else {
    const json = await db.res.json().catch(() => null);
    checks.push({ name: 'd1', ok: db.res.status === 200 && json?.status === 'OK', detail: `HTTP ${db.res.status}, status ${json?.status ?? 'unreadable'}` });
  }

  const pay = await attempt(fetchImpl, `${base}/api/checkout`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sku: SMOKE_SKU })
  }, tries, waitMs);
  if (pay.error) checks.push({ name: 'stripe-test', ok: false, detail: pay.error });
  else {
    const location = pay.res.headers.get('location') || '';
    let host = '';
    try { host = new URL(location).hostname; } catch { /* no location */ }
    const live = /cs_live_/.test(location);
    const ok = pay.res.status === 303 && host === 'checkout.stripe.com' && /cs_test_/.test(location) && !live;
    checks.push({ name: 'stripe-test', ok, detail: live ? 'REFUSED: staging made a LIVE checkout session' : `HTTP ${pay.res.status}, ${ok ? 'TEST checkout session' : 'no TEST checkout session'}` });
  }

  return { ok: checks.length === 3 && checks.every((c) => c.ok), checks };
}
