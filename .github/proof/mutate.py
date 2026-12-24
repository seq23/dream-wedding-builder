"""Undo one fix, run its test, and require that named test to go red. Usage: python3 mutate.py <id>"""
import pathlib
import subprocess
import sys

GATE = 'scripts/cadence_gate.js'
DATA = 'data/promo-code-pages.ts'
CT = 'tests/unit/cadence-refresh-debt.test.ts'
PT = 'tests/unit/promo-code-pages.test.tsx'


def vitest(test, only=None):
    return ['npx', 'vitest', 'run', test] + (['-t', only] if only else [])


M = {
    'R1': (GATE, "!excused.has(pathOf(u)));", "true);", vitest(CT, 'exactly its pages'), 'exactly its pages through'),
    'R2': (GATE, "!(age >= 0 && age <= EXCEPTION_DAYS) || ", "", vitest(CT, 'excuses nothing'), '8 days after its date excuses nothing'),
    'R3': (GATE, "|| !reason ", "", vitest(CT, 'excuses nothing'), 'no reason excuses nothing'),
    'R4': (GATE, "newUrls.filter((u) => !excused.has(pathOf(u)));", "newUrls.filter((u) => !excused.size);", vitest(CT, 'does not name'), 'does not name still counts'),
    'R5': (DATA, "'WeddingWire’s app lists 5 kinds", "'Skip the code", vitest(PT), 'weddingwire-promo-code: talks about tracking only'),
    'R6': (DATA, "weddingWireLabels[0], ...weddingWireFacts, weddingWireLabels[1]", "weddingWireLabels[0], ...weddingWireFacts", vitest(PT, 'WeddingWire'), 'closes with ours'),
    'R7': ('middleware.ts', "'appy-couple-promo-code',", "", vitest('tests/unit/middleware-trailing-slash.test.ts'), 'lists every segment the app serves'),
    'R8': (DATA, "const READ_24 = '24 Dec 2026';", "const READ_24 = '22 Dec 2026';", vitest(PT), 'says where we looked for a code, dated'),
    'kicker': ('components/PromoCodePage.tsx', 'tracking-[.08em] text-midnight-muted md:tracking-[.2em]', 'tracking-[.2em] text-midnight-muted',
               ['npx', 'playwright', 'test', 'tests/e2e/promo-journey.spec.ts', '--project=chromium', '--reporter=line',
                '-g', 'planning-wedding-promo-code: the small disclosure'], 'ends inside a 320x640 first screen'),
}

key = sys.argv[1]
path, old, new, command, expect = M[key]
target = pathlib.Path(path)
text = target.read_text()
if old not in text:
    sys.exit(f'{key}: NOT APPLIED, {path} has no {old!r}')
target.write_text(text.replace(old, new, 1))
result = subprocess.run(command, capture_output=True, text=True)
out = result.stdout + result.stderr
print(out[-4000:])
if result.returncode == 0:
    sys.exit(f'{key}: SURVIVED, the test stayed green')
if expect not in out:
    sys.exit(f'{key}: red, but not on the expected test ({expect})')
print(f'{key}: RED on "{expect}"')
