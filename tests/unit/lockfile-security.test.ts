import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type LockPkg = { version?: string };

const ROOT_FLOORS: Record<string, (v: number[]) => boolean> = {
  glob: ([a, b, c]) => a > 14 || (a === 14 && (b > 0 || (b === 0 && c >= 6))),
  minimatch: ([a, b, c]) => a > 11 || (a === 11 && (b > 0 || (b === 0 && c >= 8))),
  postcss: ([a, b, c]) => a > 8 || (a === 8 && (b > 5 || (b === 5 && c >= 23))),
  terser: ([a, b, c]) => a > 5 || (a === 5 && (b > 51 || (b === 51 && c >= 3))),
};

const MOBILE_FLOORS: Record<string, (v: number[]) => boolean> = {
  'cross-spawn': ([a, b, c]) => a > 7 || (a === 7 && (b > 1 || (b === 1 && c >= 1))),
  glob: ([a, b, c]) => a > 14 || (a === 14 && (b > 0 || (b === 0 && c >= 6))),
  minimatch: ([a, b, c]) => a > 11 || (a === 11 && (b > 0 || (b === 0 && c >= 8))),
  'node-forge': ([a, b, c]) => a > 1 || (a === 1 && (b > 4 || (b === 4 && c >= 4))),
  plist: ([a, b, c]) => a > 5 || (a === 5 && (b > 0 || (b === 0 && c >= 1))),
  terser: ([a, b, c]) => a > 5 || (a === 5 && (b > 51 || (b === 51 && c >= 3))),
  ws: ([a, b, c]) =>
    a > 8 ||
    (a === 8 && (b > 23 || (b === 23 && c >= 0))) ||
    (a === 7 && (b > 5 || (b === 5 && c >= 14))),
};

function parseSemver(version: string): number[] {
  const parts = version.split('-')[0].split('.').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    throw new Error(`unexpected semver: ${version}`);
  }
  return parts;
}

function checkLockfile(packages: Record<string, LockPkg>, floors: Record<string, (v: number[]) => boolean>): string[] {
  const entries = Object.entries(packages);
  if (entries.length === 0) throw new Error('Rule 0: lockfile must list installed packages');
  const violations: string[] = [];
  let examined = 0;
  for (const [key, pkg] of entries) {
    for (const [name, ok] of Object.entries(floors)) {
      if (key === `node_modules/${name}` || key.endsWith(`/node_modules/${name}`)) {
        examined += 1;
        if (!pkg.version || !ok(parseSemver(pkg.version))) {
          violations.push(`${key}@${pkg.version ?? 'missing'}`);
        }
      }
    }
  }
  if (examined === 0) throw new Error('Rule 0: lockfile security check examined zero target packages');
  return violations;
}

describe('Dependabot security lockfile floors', () => {
  it('root and mobile lockfiles keep all patched Dependabot floors', () => {
    const rootLock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { packages?: Record<string, LockPkg> };
    const mobileLock = JSON.parse(readFileSync('apps/mobile/package-lock.json', 'utf8')) as {
      packages?: Record<string, LockPkg>;
    };
    expect(checkLockfile(rootLock.packages ?? {}, ROOT_FLOORS)).toEqual([]);
    expect(checkLockfile(mobileLock.packages ?? {}, MOBILE_FLOORS)).toEqual([]);
    expect(() => checkLockfile({}, ROOT_FLOORS)).toThrow(/Rule 0/);
    expect(checkLockfile({ 'node_modules/postcss': { version: '8.4.31' } }, ROOT_FLOORS)).toEqual([
      'node_modules/postcss@8.4.31',
    ]);
    expect(checkLockfile({ 'node_modules/plist': { version: '3.1.1' } }, MOBILE_FLOORS)).toEqual([
      'node_modules/plist@3.1.1',
    ]);
  });
});
