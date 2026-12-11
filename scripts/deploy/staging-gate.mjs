#!/usr/bin/env node
// PRODUCTION GATE: refuses a production deploy unless staging holds a deployment marked
// STAGING_GREEN:<sha> for exactly this commit, which staging-release.mjs writes only after
// the commit was deployed to staging and its TEST smoke passed. Runs in `npm run deploy`
// (the Workers Builds production deploy command) right before the production deploy.
// A commit that never reached staging, a red smoke, or staging that cannot be read all
// stop the deploy (exit 1). There is no bypass flag.
//
//   node scripts/deploy/staging-gate.mjs          check this commit
//   node scripts/deploy/staging-gate.mjs --probe  only prove staging can be read (branch previews)

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { greenFor, greenMessage, resolveSha, stagingChildEnv, STAGING_WORKER } from './staging-lib.mjs';

export function listStagingDeployments() {
  const out = execFileSync('npx', ['wrangler', 'deployments', 'list', '--env', 'staging', '--json'], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: stagingChildEnv(process.env)
  });
  return JSON.parse(out);
}

export const gitHead = () => {
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; }
};

/** Returns the exit code; prints one line saying why. */
export function main(argv, env, deps = { list: listStagingDeployments, gitHead, log: console.log, error: console.error }) {
  let deployments;
  try {
    deployments = deps.list();
    if (!Array.isArray(deployments)) throw new Error('not a list');
  } catch (error) {
    deps.error(`NAMED STOP [STAGING_UNREADABLE] ${STAGING_WORKER} deployments could not be read (${error instanceof Error ? error.message.split('\n')[0] : error}); production is not deployed.`);
    return 1;
  }
  if (argv.includes('--probe')) {
    deps.log(`STAGING_READABLE ${deployments.length} recent deployments of ${STAGING_WORKER}`);
    return 0;
  }
  const sha = resolveSha(env, deps.gitHead);
  if (!sha) {
    deps.error('NAMED STOP [NO_SHA] the commit being deployed is unknown; production is not deployed.');
    return 1;
  }
  if (!greenFor(deployments, sha)) {
    deps.error(`NAMED STOP [NO_GREEN_STAGING] staging has no ${greenMessage(sha)}: this commit was not deployed to staging with a green TEST smoke; production is not deployed.`);
    return 1;
  }
  deps.log(`STAGING_GATE_PASS ${greenMessage(sha)} found; production may deploy.`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  process.exit(main(process.argv.slice(2), process.env));
}
