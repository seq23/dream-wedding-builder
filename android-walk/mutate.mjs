// Run in apps/mobile: undoes each fix in turn and requires its test to go red, then puts the file back.
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const DATE = 'src/WeddingDatePicker.tsx';
const CALENDAR = 'at the largest text the iPhone calendar is shrunk to fit';
const mutations = [
  ['calendar never shrunk', DATE, 'const fit = room && drawn.width > room ? room / drawn.width : 1;', 'const fit = 1;', CALENDAR],
  ['wrapped at ordinary text too', DATE, 'const enlarged = inline && fontScale > 1;', 'const enlarged = inline;', CALENDAR],
  ['empty gap left under the calendar', DATE, 'style={fit < 1 ? { height: drawn.height * fit } : undefined}', 'style={undefined}', CALENDAR],
  ['time band as wide as its words', 'src/WindowTabs.tsx', ' maxWidth: width - 2 * space[4],', '', 'a plan time band is never wider than the screen'],
];
const test = () => spawnSync('npx', ['tsx', '--test', '--test-reporter=spec', 'test/largestText.unit.ts'], { encoding: 'utf8' });

if (test().status !== 0) { console.log('SETUP FAILED: the tests are red before any change'); process.exit(1); }
let failed = 0;
for (const [name, file, from, to, expected] of mutations) {
  const before = readFileSync(file, 'utf8');
  if (!before.includes(from)) { console.log(`SETUP FAILED: ${name}: the line to undo is not in ${file}`); failed = 1; continue; }
  writeFileSync(file, before.replace(from, to));
  const run = test();
  writeFileSync(file, before);
  const lines = `${run.stdout}${run.stderr}`.split('\n');
  const red = lines.find(line => line.includes('✖') && line.includes(expected));
  const why = lines.find(line => /AssertionError|Error \[/.test(line));
  if (run.status !== 0 && red) console.log(`RED  ${name}: ${red.trim()} | ${why?.trim() ?? ''}`);
  else { console.log(`STAYED GREEN  ${name} (exit ${run.status})`); failed = 1; }
}
process.exit(failed);
