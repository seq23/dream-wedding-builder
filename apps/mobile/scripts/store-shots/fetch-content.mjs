// Fetches the owner's content (full plan, tradition packs, kits) from the private bucket into a
// folder OUTSIDE the repo, so the pictures can show what an owner really sees. The repo is public:
// nothing fetched here is ever committed or uploaded as a workflow file.
// Usage: node scripts/store-shots/fetch-content.mjs <folder outside the repo>
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const BUCKET = 'dream-wedding-builder-products';
export const TRADITION_IDS = ['catholic', 'chinese-tea', 'hindu', 'jewish', 'mexican', 'muslim-nikah', 'nigerian'];
export const OBJECTS = [
  ['plans/checklist-full-plan-v2.json', 'full-plan.json'],
  ...TRADITION_IDS.map(id => [`packs/traditions/${id}-v1.json`, `pack-${id}.json`]),
  ['app/printables-v1.zip', 'printables.zip'],
  ['app/day-of-kit-v3.zip', 'day-of-kit.zip'],
];

function fetchAll() {
  const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
  const out = resolve(process.argv[2] ?? '');
  if (!process.argv[2] || !relative(repo, out).startsWith('..')) {
    console.error('CONTENT_FOLDER_REFUSED: give a folder outside the repo');
    process.exit(1);
  }
  mkdirSync(out, { recursive: true });
  for (const [key, name] of OBJECTS) {
    const file = join(out, name);
    try {
      execFileSync('npx', ['--yes', 'wrangler@4', 'r2', 'object', 'get', `${BUCKET}/${key}`, '--remote', `--file=${file}`], { cwd: out, stdio: 'pipe' });
    } catch (error) {
      console.error(`CONTENT_NOT_READ ${key}: ${String(error.stderr ?? error.message).trim().split('\n').pop()}`);
      process.exit(1);
    }
    if (!statSync(file).size) { console.error(`CONTENT_EMPTY ${key}`); process.exit(1); }
    console.log(`read ${key} (${statSync(file).size} bytes)`);
  }
}
// capture.mjs imports TRADITION_IDS from here: fetch only when this file is the one run.
if (import.meta.url === pathToFileURL(resolve(process.argv[1] ?? '')).href) fetchAll();
