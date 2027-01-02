// The two-phone harness with no Mac: xcrun, AXe and tsx are stand-ins, so a phone that does not answer, an install
// that times out and a walk that cannot be made are all made to happen.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { TestError, type Sim } from '@seq23/device-gate';
import { cleanInstall } from '../scripts/two-phones/install';

const mobile = fileURLToPath(new URL('..', import.meta.url));

function stubs(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'two-phones-'));
  for (const [name, body] of Object.entries(files)) {
    writeFileSync(join(dir, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(dir, name), 0o755);
  }
  return dir;
}

const DEVICES = JSON.stringify({
  devices: { 'com.apple.CoreSimulator.SimRuntime.iOS-26-0': ['iPhone 17', 'iPhone 17 Pro'].map(name => ({ name, deviceTypeIdentifier: name })) },
});

function up(screen: string) {
  const dir = stubs({
    xcrun: `case "$2" in list) echo '${DEVICES}';; create) echo "udid-$3" | tr ' ' '-';; esac`,
    axe: `echo '${screen}'`,
  });
  const list = join(dir, 'phones.txt');
  const r = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/two-phones/phones.ts', 'up', list], {
    cwd: mobile, encoding: 'utf8', timeout: 60_000,
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, TWO_PHONES_BETWEEN_MS: '10', TWO_PHONES_ANSWER_MS: '1500' },
  });
  return { code: r.status, out: r.stdout + r.stderr, list };
}

test('a phone whose home screen can be read is handed to the walk', () => {
  const r = up('[{"AXLabel":"Safari"}]');
  assert.equal(r.code, 0, r.out);
  assert.equal(readFileSync(r.list, 'utf8'), 'udid-two-phones-A\nudid-two-phones-B\n');
  assert.match(r.out, /phone B: ready after/);
});

test('a phone that never shows its home screen is a named stop, not a phone to walk on', () => {
  const r = up('[]');
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /NAMED STOP \[TWO_PHONES_PHONE_NOT_READY\] phone A booted but did not answer/);
});

function phoneThatFails(installs: number) {
  const calls: string[] = [];
  const sim = {
    udid: 'u', ids: { bundleId: 'b' }, terminate() {},
    simctl(args: string[]) {
      calls.push(args[0]!);
      if (args[0] === 'install' && calls.filter(c => c === 'install').length <= installs) throw new TestError('simctl install failed (-1): ETIMEDOUT');
    },
  } as unknown as Sim;
  return { sim, calls };
}

test('an install that times out once is made again, and the time is printed', () => {
  const { sim, calls } = phoneThatFails(1), said: string[] = [];
  cleanInstall(sim, 'App.app', 'A', line => said.push(line));
  assert.deepEqual(calls, ['uninstall', 'install', 'install']);
  assert.match(said.join('\n'), /install 1 failed after \d+s[\s\S]*installed in \d+s/);
});

test('an install that times out twice stops the walk', () => {
  const { sim, calls } = phoneThatFails(2);
  assert.throws(() => cleanInstall(sim, 'App.app', 'A', () => {}), /ETIMEDOUT/);
  assert.equal(calls.filter(c => c === 'install').length, 2);
});

test('phones that never answer: three tries, each after a restart, no walk, red', () => {
  const dir = stubs({ tsx: 'echo "$*" >> "$CALLS"; [ "$2" = up ] && exit 2; exit 0' });
  const calls = join(dir, 'calls.txt');
  const r = spawnSync('bash', ['scripts/two-phones/run.sh', 'App.app', join(dir, 'out')], {
    cwd: mobile, encoding: 'utf8', timeout: 60_000, env: { ...process.env, TSX: join(dir, 'tsx'), CALLS: calls },
  });
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stdout, /NAMED STOP \[TWO_PHONES_MAC_TOO_SLOW\]/);
  const made = readFileSync(calls, 'utf8').trim().split('\n').map(line => line.split(' ')[1]);
  assert.deepEqual(made, ['up', 'down', 'up', 'down', 'up']);
});

// The limits fit each other: run.sh's three tries, each with two phones taking the whole wait, plus about an
// hour to build and walk, end inside the job, so a slow Mac is named by the harness and never cut off by GitHub.
test('three tries with two slow phones each still end inside the two-phones job', () => {
  const wait = /TWO_PHONES_ANSWER_MS \?\? (\d+) \* 60_000/.exec(readFileSync(join(mobile, 'scripts/two-phones/phones.ts'), 'utf8'));
  const job = /\n  two-phones:\n[\s\S]*?timeout-minutes: (\d+)/.exec(readFileSync(join(mobile, '../../.github/workflows/device-gate.yml'), 'utf8'));
  assert.ok(wait && job, 'both limits were read');
  assert.equal(Number(wait[1]), 20, 'a phone gets 20 minutes to answer');
  assert.ok(3 * 2 * Number(wait[1]) + 60 <= Number(job[1]), `the job ends at ${job[1]} minutes`);
});
