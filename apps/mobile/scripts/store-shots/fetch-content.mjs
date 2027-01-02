// Fetches the owner's content (full plan, tradition packs, kits) from the private bucket into a
// folder OUTSIDE the repo, so the pictures can show what an owner really sees. The repo is public:
// nothing fetched here is ever committed or uploaded as a workflow file.
// The files are the ones the app itself downloads (lib/app-unlock.ts), so a new kit version is
// named in one place. tsx reads that TypeScript file, so run it from the repo root:
//   apps/mobile/node_modules/.bin/tsx apps/mobile/scripts/store-shots/fetch-content.mjs <folder outside the repo>
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BUCKET = 'dream-wedding-builder-products';
// full-plan.json, pack-<tradition>.json, printables.zip, day-of-kit.zip: the names capture.mjs reads.
const localName = ({ id, key }) => `${id.replace(/^tradition-/, 'pack-')}${key.slice(key.lastIndexOf('.'))}`;

async function fetchAll() {
  const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
  const out = resolve(process.argv[2] ?? '');
  if (!process.argv[2] || !relative(repo, out).startsWith('..')) {
    console.error('CONTENT_FOLDER_REFUSED: give a folder outside the repo');
    process.exit(1);
  }
  const { APP_ASSETS } = await import('../../../../lib/app-unlock.ts');
  mkdirSync(out, { recursive: true });
  for (const asset of APP_ASSETS) {
    const { key } = asset;
    const file = join(out, localName(asset));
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
fetchAll().catch(error => { console.error(`CONTENT_NOT_READ: ${error.message}`); process.exit(1); });
