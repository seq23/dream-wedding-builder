"""Breaks one fix at a time, runs its test, puts the file back. Argument: the apps/mobile folder."""
import pathlib
import subprocess
import sys

app = pathlib.Path(sys.argv[1])
MUTATIONS = [
    ('step names always four across (the old layout)', 'src/StepBar.tsx',
     "const across = [4, 2].find", "const across = 4 || [4, 2].find", 'test/stepBar.unit.ts'),
    ('step names never stack in one column', 'src/StepBar.tsx',
     "?? 1;", "?? 2;", 'test/stepBar.unit.ts'),
    ('headline grows without limit', 'app/feel.tsx',
     "maxFontSizeMultiplier: 2.4", "maxFontSizeMultiplier: 3.57", 'test/stepBar.unit.ts'),
    ('Reminders heading grows without limit', 'app/reminders.tsx',
     ' maxFontSizeMultiplier={3}', ' maxFontSizeMultiplier={3.57}', 'test/stepBar.unit.ts'),
    ('first screen no longer draws the step bar', 'app/feel.tsx',
     '<StepBar step={step} />', '', 'test/stepBar.unit.ts'),
    ('no room under the logo letters', 'src/Logo.tsx',
     ' paddingBottom: 4, marginBottom: -4,', '', 'test/largestText.unit.ts'),
    ('tab names grow without the cap', 'src/TabLabel.tsx',
     'const cap = Math.max(1, room / WIDEST);', 'const cap = 4;', 'test/tabLabel.unit.ts'),
    ('tab bar draws the old name again', 'app/(tabs)/_layout.tsx',
     'tabBarLabel: ({ color: tint, children }) => <TabLabel color={tint} tabs={TABS.length}>{children}</TabLabel>', '', 'test/tabLabel.unit.ts'),
]
for label, path, old, new, check in MUTATIONS:
    file = app / path
    original = file.read_text()
    assert old in original, label
    try:
        file.write_text(original.replace(old, new, 1))
        run = subprocess.run(['npx', 'tsx', '--test', '--test-reporter=tap', check], cwd=app, capture_output=True, text=True)
        red = [line for line in run.stdout.splitlines() if line.startswith('not ok')]
        print(label, '| exit', run.returncode, '|', '; '.join(red) or 'NOTHING WENT RED')
    finally:
        file.write_text(original)
