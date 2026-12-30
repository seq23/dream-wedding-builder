import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

/** runner-check.sh on a made-up Mac: `memsize` is what `sysctl -n hw.memsize` answers, null a failed read. */
function runnerCheck(memsize: number | null) {
  const dir = mkdtempSync(join(tmpdir(), 'runner-'));
  const sysctl = `#!/bin/bash\n[ "$2" = hw.ncpu ] && { echo 4; exit 0; }\n${memsize === null ? 'exit 1' : `echo ${memsize}`}\n`;
  writeFileSync(join(dir, 'sysctl'), sysctl, { mode: 0o755 });
  const script = fileURLToPath(new URL('../scripts/two-phones/runner-check.sh', import.meta.url));
  const run = spawnSync('bash', [script], { encoding: 'utf8', env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}` } });
  rmSync(dir, { recursive: true });
  return { code: run.status, said: run.stdout };
}

test('a runner too small for two Simulators is refused before the build', () => {
  const small = runnerCheck(7 * 1024 ** 3);
  assert.equal(small.code, 1);
  assert.match(small.said, /NAMED STOP \[TWO_PHONES_RUNNER_TOO_SMALL\]/);
  const unread = runnerCheck(null);
  assert.equal(unread.code, 1);
  assert.match(unread.said, /NAMED STOP \[TWO_PHONES_RUNNER_UNKNOWN\]/);
  assert.equal(runnerCheck(14 * 1024 ** 3).code, 0);

  const workflow = readFileSync(new URL('../../../.github/workflows/device-gate.yml', import.meta.url), 'utf8');
  const job = workflow.slice(workflow.indexOf('\n  two-phones:'));
  const check = job.indexOf('run: bash scripts/two-phones/runner-check.sh');
  assert.ok(check >= 0 && check < job.indexOf('xcodebuild -workspace'), 'two-phones must check its runner before building');
});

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
