#!/usr/bin/env node
// Replays one day of shared-plan traffic (3,000 opens, 1,000 writes) on STAGING. A real
// create needs a paid buyer, so the test shares are seeded straight into the staging
// database (never production: the database name below is the staging one). Eight CI jobs
// run `replay` side by side, because one connection is stopped at 600 requests a day and
// one share at 300; `prove` then checks the limits and reports row counts.
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function previewOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.workers.dev') || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw Error('Use an isolated workers.dev preview origin.');
  }
  return url.origin;
}

const hex = () => randomBytes(32).toString('hex');
export const testShare = () => ({ id: hex(), owner: hex() });
// A synthetic opaque fixture, no plan or paid text; every revision is distinct.
export function ciphertextFor(revision) {
  const fixture = Buffer.alloc(24000, 17);
  fixture.writeUInt32BE(revision, 0);
  return fixture.toString('base64');
}
/** Test shares that end in a day. Only the hashes of the secrets are written. */
export const seedSql = (shares, now) => shares.map(({ id, owner }) =>
  `INSERT INTO app_plan_shares (id, ciphertext, revision, expires_at) VALUES ('${id}', '${ciphertextFor(1)}', 1, ${now + 86400000});\n`
  + `INSERT INTO app_share_secrets (share_id, owner_hash, created_at) VALUES ('${id}', '${createHash('sha256').update(owner).digest('hex')}', ${now});`,
).join('\n');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
/** One paced request to the share route; anything but the expected status stops the run. */
export function caller({ origin, fetcher = fetch, pause = sleep }) {
  origin = previewOrigin(origin);
  return async function call(method, expected, { id, secret, revision, body } = {}) {
    // 550 ms between requests keeps one connection below 120 a minute.
    await pause(550);
    const query = `?id=${id}${revision === undefined ? '' : `&revision=${revision}`}`;
    const response = await fetcher(`${origin}/api/plan-share${query}`, {
      method, redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { 'content-type': 'application/json', ...(secret ? { 'x-share-secret': secret } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const wanted = [expected].flat();
    if (!wanted.includes(response.status)) throw Error(`Expected ${wanted.join(' or ')}, received ${response.status} for ${method}`);
    return { status: response.status, data: response.status === 204 ? null : await response.json() };
  };
}

/** Two phones on each seeded share: 250 requests a share, then the owner stops it. */
export async function replayAppDay({ shares, ...options }) {
  const call = caller(options);
  const done = { opens: 0, writes: 0, unchanged: 0 };
  for (const [k, { id, owner }] of shares.entries()) {
    try {
      const partner = (await call('POST', 201, { id })).data.secret;
      await call('POST', 409, { id });
      const phones = [{ secret: owner, held: 1 }, { secret: partner, held: 1 }];
      let revision = 1;
      for (let i = 0; i < 250; i++) {
        if (i % 4 === (k % 2 ? 0 : 3)) {
          const phone = phones[(i >> 2) % 2];
          const updated = await call('PUT', 200, { id, secret: phone.secret, body: { ciphertext: ciphertextFor(revision + 1), revision } });
          if (updated.data.revision !== revision + 1) throw Error('Plan write lost its revision.');
          phone.held = ++revision;
          done.writes++;
        } else {
          const phone = phones[i % 2];
          const current = phone.held === revision;
          const plan = await call('GET', current ? 204 : 200, { id, secret: phone.secret, revision: phone.held });
          if (!current && (plan.data.ciphertext !== ciphertextFor(revision) || plan.data.revision !== revision)) throw Error('Plan read lost content or revision.');
          phone.held = revision;
          done.opens++;
          if (current) done.unchanged++;
        }
      }
    } finally {
      await call('DELETE', 200, { id, secret: owner });
      await call('GET', 404, { id, secret: owner });
    }
  }
  return done;
}

/** After the replay, on a quiet staging: refusals cost nothing, one share's ceiling, Stop at it. */
export async function proveLimits({ share, query, ...options }) {
  const call = caller(options);
  const counters = async () => JSON.stringify(await query('SELECT day, requests, writes FROM app_share_capacity ORDER BY day DESC LIMIT 1'));
  await query(seedSql([share], Date.now()));
  try {
    const before = await counters();
    for (let i = 0; i < 5; i++) {
      await call('GET', 404, { id: hex(), secret: share.owner });
      await call('GET', 404, { id: share.id, secret: hex() });
    }
    const after = await counters();
    if (before !== after) throw Error(`Refused requests moved the daily counter: ${before} -> ${after}`);
    // One open stamps the share with the server's own day; then its count is moved to 299.
    await call('GET', 200, { id: share.id, secret: share.owner });
    await query(`UPDATE app_share_secrets SET used = 299 WHERE share_id = '${share.id}'`);
    await call('GET', 200, { id: share.id, secret: share.owner });
    await call('GET', 429, { id: share.id, secret: share.owner });
  } finally {
    await call('DELETE', 200, { id: share.id, secret: share.owner });
  }
  await call('GET', 404, { id: share.id, secret: share.owner });
  return { refusedKeptCounter: true, shareCeiling: '200 then 429', stopAtCeiling: 200 };
}

const DB = 'dream-wedding-builder-staging';
const wrangler = args => execFileSync('npx', ['wrangler', ...args], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'inherit'] });
const query = sql => JSON.parse(wrangler(['d1', 'execute', DB, '--env', 'staging', '--remote', '--json', '--command', sql])).at(-1).results;
const rowsWritten = () => JSON.parse(wrangler(['d1', 'info', DB, '--env', 'staging', '--json'])).rows_written_24h;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const step = process.argv[2];
    const origin = process.env.APP_LOAD_PREVIEW_ORIGIN;
    if (!origin) throw Error('APP_LOAD_PREVIEW_ORIGIN is missing; nothing was checked.');
    previewOrigin(origin);
    if (step === 'replay') {
      const shares = [testShare(), testShare()];
      query(seedSql(shares, Date.now()));
      const result = await replayAppDay({ origin, shares });
      console.log(`LOAD_APP_DAY PASS opens=${result.opens} writes=${result.writes} unchanged=${result.unchanged} cleanup=confirmed`);
    } else if (step === 'prove') {
      console.log(`LOAD_APP_LIMITS PASS ${JSON.stringify(await proveLimits({ origin, share: testShare(), query }))}`);
      console.log(`ROWS ${JSON.stringify(query("SELECT (SELECT COUNT(*) FROM app_plan_shares) AS shares, (SELECT COUNT(*) FROM rate_events WHERE bucket LIKE 'app-share%') AS limit_rows, (SELECT SUM(requests) FROM app_share_capacity) AS requests, (SELECT SUM(writes) FROM app_share_capacity) AS writes")[0])} rows_written_24h=${rowsWritten()}`);
    } else if (step === 'rows') {
      console.log(`ROWS rows_written_24h=${rowsWritten()}`);
    } else throw Error('Say replay, prove or rows.');
  } catch (error) {
    console.error(`NAMED STOP [APP_DAY_LOAD_FAILED] ${error.message.slice(0, 300)}`);
    process.exitCode = 1;
  }
}
