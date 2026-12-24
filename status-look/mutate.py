"""Temporary proof only: breaks one fix at a time, runs the role test, puts the file back."""
import pathlib
import subprocess
import sys

app = pathlib.Path(sys.argv[1])
TEST = 'test/accessibilityRole.unit.ts'
MUTATIONS = [
    ('accessibilityRole="status" put back on the Saving line', 'app/(tabs)/more/sharing.tsx',
     '<StatusText style={type.sub}>Saving…</StatusText>', '<Text accessibilityRole="status" style={type.sub}>Saving…</Text>'),
    ('no polite live region for Android', 'src/StatusText.tsx',
     ' accessibilityLiveRegion="polite"', ''),
    ('no announcement on iPhone', 'src/StatusText.tsx',
     "if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibilityWithOptions(children, { queue: true });", ''),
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
