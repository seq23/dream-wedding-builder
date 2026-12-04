import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { judge } from '../scripts/store/asc-build-check.mjs';

const b = (version: string, processingState: string) => ({ attributes: { version, processingState } });

test('only a VALID build with the same number counts as uploaded', () => {
  assert.equal(judge({ ok: true, builds: [b('16', 'VALID')] }, '16'), 'valid');
  assert.equal(judge({ ok: true, builds: [b('15', 'VALID')] }, '16'), 'missing');
  assert.equal(judge({ ok: true, builds: [] }, '16'), 'missing');
  assert.equal(judge({ ok: true, builds: [b('16', 'PROCESSING')] }, '16'), 'processing');
});

test('Apple rejecting the build in processing is invalid, even beside a VALID copy', () => {
  assert.equal(judge({ ok: true, builds: [b('16', 'INVALID')] }, '16'), 'invalid');
  assert.equal(judge({ ok: true, builds: [b('16', 'VALID'), b('16', 'FAILED')] }, '16'), 'invalid');
});

test('a failed or empty read is unknown, never valid', () => {
  assert.equal(judge({ ok: false }, '16'), 'unknown');
  assert.equal(judge({ ok: true }, '16'), 'unknown');
  assert.equal(judge(null, '16'), 'unknown');
});

test('the script stops by name without a key instead of passing', () => {
  const r = spawnSync(process.execPath, ['scripts/store/asc-build-check.mjs', '6834891267', '16'], {
    cwd: new URL('..', import.meta.url), env: { ...process.env, ASC_KEY_PATH: '', ASC_KEY_ID: '', ASC_ISSUER_ID: '' }, encoding: 'utf8',
  });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /NAMED STOP \[ASC_KEY_MISSING\]/);
});
