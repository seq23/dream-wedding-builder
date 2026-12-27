import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('both simulator installs finish before the first app launch', () => {
  const source = readFileSync(new URL('../scripts/two-phones/walk.ts', import.meta.url), 'utf8');
  const start = source.indexOf('async function walk(');
  assert.ok(start >= 0, 'the simulator walk is missing');
  const setup = source.slice(start);
  const firstLaunch = setup.search(/\.sim\.launch\(/);
  assert.ok(firstLaunch >= 0, 'the simulator walk never launches an app');
  for (const phone of ['a', 'b']) {
    const install = setup.indexOf(`seed(${phone},`);
    assert.ok(install >= 0 && install < firstLaunch, `phone ${phone.toUpperCase()} must be installed before launch`);
  }
});
