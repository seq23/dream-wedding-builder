#!/usr/bin/env node
// GUARD: nothing can publish this site without first building the worker it
// publishes.
//
// wrangler.jsonc points `main` at .open-next/worker.js. That file is produced by
// `opennextjs-cloudflare build` and by nothing else - `next build` does not make
// it. So any script that uploads or deploys without building first is a deploy
// that cannot work on a clean checkout.
//
// It does not fail locally, ever. .open-next is gitignored but it is still SITTING
// THERE on any machine that has run preview or deploy once, so the entry point is
// found and everything looks fine. Only a clean CI checkout exposes it, which is
// how it reached production configuration unnoticed on 2026-09-01.
//
// The two commands Workers Builds actually runs live in the Cloudflare dashboard,
// outside this repo and outside code review. This validator cannot read them. What
// it can do is (a) enforce the invariant for every script in this repo, and (b)
// hold the dashboard values recorded in docs/runbooks/deployment.md to the same
// rule, so the documented configuration is at least self-consistent and a drift is
// a reviewable diff rather than a silent click.
//
// Rule 0: zero scripts examined is a failure, not a pass.

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const failures = [];
const fail = (message) => failures.push(message);

const pkg = JSON.parse(read('package.json'));
const scripts = pkg.scripts ?? {};

// wrangler.jsonc has comments; strip them before parsing.
const wrangler = JSON.parse(read('wrangler.jsonc').replace(/^\s*\/\/.*$/gm, ''));
// `main` is either OpenNext's generated worker itself, or a thin wrapper (worker.ts,
// which adds the cron `scheduled` handler) that imports it. Either way the file that
// only `opennextjs-cloudflare build` produces is .open-next/worker.js.
const BUILT = '.open-next/worker.js';
// The wrapper's fetch must reach the OpenNext handler on EVERY request: either
// `fetch: handler.fetch`, or a fetch(request, env, ctx) method whose one and only
// `return` is `handler.fetch(request, env, ctx)` (side work such as the Pinterest
// visit log goes through ctx.waitUntil and can never short-circuit a page).
export function forwardsFetch(src) {
  if (/fetch:\s*handler\.fetch\s*[,}\n]/.test(src)) return true;
  const m = src.match(/\bfetch\s*\(\s*request\b[^)]*\)\s*(?::[^{]*)?\{([\s\S]*?)\n  \}/);
  if (!m) return false;
  // The two allowed early answers, matched word for word, both impossible on production:
  // the staging Worker's Stripe TEST-key stop (lib/staging-guard.ts, null there) and the
  // staging timed-jobs call (lib/staging-jobs.ts, false unless APP_ENV is staging).
  const body = m[1]
    .replace(/\n\s*if \(stop\) return stagingStopResponse\(stop\);/, '')
    .replace(/\n\s*if \(isStagingJobsRequest\(request, env as unknown as StagingJobsEnv\)\) \{\n\s*return runStagingJobs\(request, env as unknown as StagingJobsEnv, waitUntil => worker\.scheduled\(null, env as RetryEnv & AlertEnv, \{ waitUntil \}\)\);\n\s*\}/, '');
  const returns = body.match(/\breturn\b[^;]*;/g) ?? [];
  // Exactly one way out, and it is the OpenNext handler: either directly, or as the app
  // behind the edge page cache (lib/edge-cache.ts), which calls it for every request it
  // does not already hold a public page for (optionally followed by the shared R2 copy).
  const HANDLER = 'handler\\.fetch\\(\\s*request\\s*,\\s*env\\s*,\\s*ctx\\s*\\)';
  return returns.length === 1 && new RegExp(`^return\\s+(?:${HANDLER}|serveWithEdgeCache\\(\\s*request\\s*,[^;]*\\(\\)\\s*=>\\s*${HANDLER}\\s*(?:,\\s*\\w+\\s*)?\\));$`).test(returns[0]);
}
const mainFile = wrangler.main;
if (!mainFile) fail('wrangler.jsonc: no "main" entry point declared');
else if (mainFile !== BUILT) {
  const wrapper = fs.existsSync(path.join(ROOT, mainFile)) ? read(mainFile) : '';
  if (!wrapper) fail(`wrangler.jsonc main "${mainFile}" does not exist`);
  else if (!/from\s+['"]\.\/\.open-next\/worker\.js['"]/.test(wrapper)) fail(`wrangler.jsonc main "${mainFile}" does not import ./${BUILT}, so it does not serve the Next.js app`);
  else if (!forwardsFetch(wrapper)) fail(`wrangler.jsonc main "${mainFile}" does not forward fetch to the OpenNext handler`);
}
const entryPoint = BUILT;

const WORKER_BUILD = 'opennextjs-cloudflare build';
// Anything that ships bytes to Cloudflare.
const PUBLISHERS = [
  /opennextjs-cloudflare\s+(deploy|upload|preview)/,
  /wrangler\s+deploy/,
  /wrangler\s+versions\s+upload/
];

const producers = Object.entries(scripts).filter(([, cmd]) => cmd.includes(WORKER_BUILD)).map(([name]) => name);
if (producers.length === 0) fail(`no npm script runs "${WORKER_BUILD}", so nothing in this repo can produce ${entryPoint}`);

// --- 1. Every publishing script builds the worker first ----------------------
const publishing = Object.entries(scripts).filter(([, cmd]) => PUBLISHERS.some((rx) => rx.test(cmd)));
if (publishing.length === 0) fail('examined 0 publishing scripts - either the deploy scripts are gone or this guard has stopped matching them');
for (const [name, cmd] of publishing) {
  const buildAt = cmd.indexOf(WORKER_BUILD);
  const publishAt = Math.min(...PUBLISHERS.map((rx) => { const m = rx.exec(cmd); return m ? m.index : Number.MAX_SAFE_INTEGER; }));
  if (buildAt === -1) fail(`script "${name}" publishes without running "${WORKER_BUILD}" first, so ${entryPoint} will not exist on a clean checkout`);
  else if (buildAt > publishAt) fail(`script "${name}" runs "${WORKER_BUILD}" after it publishes`);
}

// --- 2. `build` must not be mistaken for a worker build ----------------------
// This is the assumption that caused the incident. It is recorded as an assertion
// so that if someone later makes `build` produce the worker, they are forced to
// come here and update the runbook table rather than leaving it stale.
const buildScript = scripts.build ?? '';
if (buildScript && buildScript.includes(WORKER_BUILD)) {
  fail('"build" now runs the worker build. That is a valid choice, but @opennextjs/aws invokes "npm run build" itself, so this recurses unless open-next.config.ts sets buildCommand. Update docs/runbooks/deployment.md and this check together.');
}

// --- 3. The recorded dashboard configuration obeys the same rule -------------
const runbook = read('docs/runbooks/deployment.md');

// Workers Builds has one row per TRIGGER, and each trigger keeps its own copy of
// the build and deploy commands. Restoring one trigger does not restore another:
// that is precisely how the 2026-09-01 incident survived its first fix. So every
// trigger row is checked, and a table that lists fewer than the triggers that
// actually exist is a failure rather than a short loop that quietly passes.
const MIN_TRIGGERS = 2; // production + non-production; raise this when a trigger is added
const triggerRows = [...runbook.matchAll(
  /^\|\s*([^|]*?)\s*\|\s*([^|]*?)\s*\|\s*`([^`]+)`\s*\|\s*`([^`]+)`\s*\|\s*$/gm,
)]
  .map((m) => ({ trigger: m[1].trim(), branches: m[2].trim(), build: m[3].trim(), deploy: m[4].trim() }))
  .filter((r) => r.trigger && !/^-+$/.test(r.trigger) && r.trigger.toLowerCase() !== 'trigger');

if (triggerRows.length === 0) {
  fail('docs/runbooks/deployment.md: the Workers Builds trigger table is missing or unparseable, so the dashboard configuration is unrecorded and undiffable');
} else if (triggerRows.length < MIN_TRIGGERS) {
  fail(`docs/runbooks/deployment.md: only ${triggerRows.length} Workers Builds trigger(s) recorded, expected at least ${MIN_TRIGGERS}. Each trigger holds its own deploy command; an unrecorded one can fail alone.`);
}

const seen = new Set();
for (const row of triggerRows) {
  if (seen.has(row.trigger)) fail(`docs/runbooks/deployment.md: trigger "${row.trigger}" is listed twice`);
  seen.add(row.trigger);
  for (const label of ['build', 'deploy']) {
    const value = row[label];
    const scriptName = value.startsWith('npm run ') ? value.slice('npm run '.length).trim() : null;
    if (!scriptName) {
      fail(`trigger "${row.trigger}": recorded ${label} command "${value}" is not an npm script. Deploy behaviour must live in package.json where it is code-reviewed, not in a dashboard field.`);
      continue;
    }
    if (!scripts[scriptName]) {
      fail(`trigger "${row.trigger}": recorded ${label} command runs "${scriptName}", which is not a script in package.json`);
      continue;
    }
    if (label === 'deploy' && !scripts[scriptName].includes(WORKER_BUILD)) {
      fail(`trigger "${row.trigger}": recorded deploy command "${value}" does not run "${WORKER_BUILD}", so the deploy stage cannot find ${entryPoint}`);
    }
  }
}

// --- 4. The production deploy registers the cron schedule, and proves it -----
// Incident 2026-10-09 (PR #24): the hourly delivery retry lives in wrangler.jsonc
// "triggers". Only `wrangler deploy` (which `opennextjs-cloudflare deploy` runs)
// applies triggers; `wrangler versions upload` never does. The production deploy
// command must apply them and then run the read-only live check.
const crons = wrangler.triggers?.crons ?? [];
if (/scheduled\s*\(/.test(mainFile && fs.existsSync(path.join(ROOT, mainFile)) ? read(mainFile) : '') && crons.length === 0) {
  fail(`${mainFile} has a scheduled handler but wrangler.jsonc declares no triggers.crons, so it never runs`);
}
if (crons.length) {
  const prod = triggerRows.find((r) => r.branches.includes('main') && !/except/i.test(r.branches));
  const cmd = prod && prod.deploy.startsWith('npm run ') ? scripts[prod.deploy.slice('npm run '.length).trim()] ?? '' : '';
  if (!prod) fail('docs/runbooks/deployment.md: no production (main) trigger row, so the cron-registering deploy cannot be checked');
  else if (!/opennextjs-cloudflare\s+deploy|wrangler\s+deploy/.test(cmd) || /versions\s+upload/.test(cmd)) fail(`trigger "${prod.trigger}": deploy command "${prod.deploy}" does not run \`wrangler deploy\`, so wrangler.jsonc triggers.crons (${crons.join(', ')}) are never applied`);
  else if (!/deploy[^&]*&&\s*node scripts\/check-live-cron\.mjs/.test(cmd)) fail(`trigger "${prod.trigger}": deploy command "${prod.deploy}" does not finish with "node scripts/check-live-cron.mjs", so a deploy that drops the cron schedule passes`);
}
const recordedCount = triggerRows.length;

console.log(`worker entrypoint: main=${mainFile} entry_point=${entryPoint} producers=${producers.length} publishing_scripts=${publishing.length} recorded_triggers=${recordedCount} crons=${crons.length}`);
if (failures.length) {
  for (const message of failures) console.error(`  FAIL ${message}`);
  console.error(`worker entrypoint: FAIL (${failures.length} problem(s))`);
  process.exit(1);
}
console.log(`worker entrypoint: PASS (${publishing.length} publishing scripts all build ${entryPoint} first; recorded dashboard commands consistent across ${recordedCount} triggers)`);
