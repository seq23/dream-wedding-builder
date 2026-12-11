#!/usr/bin/env node
// STAGING RELEASE: the first half of every production deploy (docs/STAGING.md).
// After `opennextjs-cloudflare build`, in this order:
//   1. apply every D1 migration in migrations/ to the STAGING database
//   2. deploy the built app to the staging Worker, marked STAGING_CANDIDATE:<sha>
//   3. run the TEST smoke against staging (page, D1, a Stripe TEST checkout session)
//   4. only when every smoke check passed, mark that same version STAGING_GREEN:<sha>
// Any failure exits 1 before step 4, so staging-gate.mjs then refuses production.
// Staging has its own D1 and R2, Stripe TEST keys only, no crons and no email key.

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
// @ts-ignore -- plain .mjs
import { readWranglerConfig } from '../check-live-cron.mjs';
import { candidateMessage, candidateVersion, greenMessage, resolveSha, smoke, stagingChildEnv, STAGING_D1, STAGING_WORKER } from './staging-lib.mjs';
import { gitHead, listStagingDeployments } from './staging-gate.mjs';

const run = (cmd, args, env) => execFileSync(cmd, args, { stdio: 'inherit', env });

export async function main(env, deps = {
  run, list: listStagingDeployments, smoke, gitHead, log: console.log, error: console.error,
  base: () => readWranglerConfig().env?.staging?.vars?.APP_BASE_URL
}) {
  const sha = resolveSha(env, deps.gitHead);
  if (!sha) { deps.error('NAMED STOP [NO_SHA] the commit being released is unknown; nothing was deployed.'); return 1; }
  const base = deps.base();
  // Never the CI-provided (production) Worker name: see stagingChildEnv.
  const childEnv = stagingChildEnv(env);
  try {
    deps.run('npx', ['wrangler', 'd1', 'migrations', 'apply', STAGING_D1, '--env', 'staging', '--remote'], childEnv);
    deps.run('npx', ['opennextjs-cloudflare', 'deploy', '--env', 'staging', '--message', candidateMessage(sha)], childEnv);
  } catch (error) {
    deps.error(`NAMED STOP [STAGING_DEPLOY_FAILED] ${error instanceof Error ? error.message.split('\n')[0] : error}`);
    return 1;
  }
  let version;
  try { version = candidateVersion(deps.list(), sha); } catch { version = null; }
  if (!version) { deps.error(`NAMED STOP [STAGING_CANDIDATE_MISSING] no ${candidateMessage(sha)} deployment on ${STAGING_WORKER}`); return 1; }

  const result = await deps.smoke(base);
  for (const c of result.checks) deps.log(`SMOKE ${c.ok ? 'PASS' : 'FAIL'} ${c.name}: ${c.detail}`);
  if (!result.ok) { deps.error(`NAMED STOP [STAGING_SMOKE_RED] ${base} failed its TEST smoke; staging is not marked green and production will not deploy.`); return 1; }

  try {
    deps.run('npx', ['wrangler', 'versions', 'deploy', `${version}@100`, '--env', 'staging', '--message', greenMessage(sha), '--yes'], childEnv);
  } catch (error) {
    deps.error(`NAMED STOP [STAGING_MARK_FAILED] ${error instanceof Error ? error.message.split('\n')[0] : error}`);
    return 1;
  }
  deps.log(`OUTPUT ${greenMessage(sha)} on ${STAGING_WORKER} (version ${version}, ${base})`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  process.exit(await main(process.env));
}
