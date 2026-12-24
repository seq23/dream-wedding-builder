"""Temporary proof only: takes the letter room off one heading style at a time and runs the test."""
import pathlib
import subprocess
import sys

app = pathlib.Path(sys.argv[1])
TEST = 'test/largestText.unit.ts'
MUTATIONS = [
    ('no letter room on the title style', 'src/theme.ts', 'lineHeight: 30, ...serifFoot },', 'lineHeight: 30 },'),
    ('no letter room on the big feel headline', 'app/feel.tsx', 'color: color.midnight, ...serifFoot };\n// The biggest',
     'color: color.midnight };\n// The biggest'),
    ('room of zero points', 'src/theme.ts', 'paddingBottom: 4, marginBottom: -4 }', 'paddingBottom: 0, marginBottom: -0 }'),
]


def run():
    return subprocess.run(['npx', 'tsx', '--test', '--test-reporter=tap', TEST], cwd=app, capture_output=True, text=True)


clean = run()
print(f'unchanged | exit {clean.returncode}')
if clean.returncode:
    print(clean.stdout[-3000:], clean.stderr[-2000:])
    sys.exit(1)

failed = False
for name, path, old, new in MUTATIONS:
    file = app / path
    before = file.read_text()
    if before.count(old) != 1:
        print(f'{name} | the text to break appears {before.count(old)} times')
        sys.exit(1)
    file.write_text(before.replace(old, new))
    try:
        result = run()
    finally:
        file.write_text(before)
    red = [line.strip() for line in result.stdout.splitlines() if line.strip().startswith('not ok')]
    print(f'{name} | exit {result.returncode} | {"; ".join(red) or "NOTHING WENT RED"}')
    failed = failed or result.returncode == 0 or not red
sys.exit(1 if failed else 0)
