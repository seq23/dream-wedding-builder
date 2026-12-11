import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PRODUCTION_ORIGIN, STAGING_ORIGIN, serverOrigin } from '../src/server';

// Previews talk to staging, never production; store builds talk to production (docs/STAGING.md).
test('preview builds talk to staging, store builds to production', () => {
  assert.equal(serverOrigin({ preview: '1' }), STAGING_ORIGIN);
  assert.equal(serverOrigin({ server: 'staging' }), STAGING_ORIGIN);
  assert.equal(serverOrigin({}), PRODUCTION_ORIGIN);
  assert.equal(serverOrigin({ preview: '', server: '' }), PRODUCTION_ORIGIN);
});
test('the EAS preview and development profiles name staging; production does not', () => {
  const eas = JSON.parse(readFileSync(new URL('../eas.json', import.meta.url), 'utf8'));
  for (const profile of ['development', 'preview']) assert.equal(eas.build[profile].env?.EXPO_PUBLIC_DW_SERVER, 'staging');
  for (const profile of ['production', 'simulator']) assert.equal(eas.build[profile].env?.EXPO_PUBLIC_DW_SERVER, undefined);
});
test('no server call in the app names the production host directly', () => {
  const walk = (dir: string): string[] => readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const root = new URL('..', import.meta.url).pathname;
  const offenders = [...walk(join(root, 'src')), ...walk(join(root, 'app'))]
    .filter(f => /\.(ts|tsx)$/.test(f) && !f.endsWith('server.ts'))
    .filter(f => /['"`]https:\/\/weddingplannerfree\.com\/api\//.test(readFileSync(f, 'utf8')) || /ORIGIN = ['"]https:/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(offenders, []);
});
