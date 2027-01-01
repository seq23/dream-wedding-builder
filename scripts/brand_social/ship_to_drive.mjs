#!/usr/bin/env node
// A finished video goes to Google Drive and its Mac copies go to the Trash (owner ask, 1 Jan 2027).
//   node scripts/brand_social/ship_to_drive.mjs <video dir>
// <video dir> holds video.mp4, cover.jpg, caption.txt, contact-sheet.jpg and post.json (number, title).
// The four files are moved to the Trash, and that video's work folder removed, only when Drive reports
// the same md5 for all four. Anything else (no listing, a different file already there, a bad copy) keeps everything.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DRIVE = 'gdrive:Marketing Videos/Dream Wedding/';

const runRclone = (args) => {
  const r = spawnSync('rclone', args, { encoding: 'utf8', maxBuffer: 16e6 });
  if (r.status !== 0) throw new Error(`rclone ${args[0]} failed: ${String(r.stderr || r.error?.message || '').trim().slice(-200)}`);
  return r.stdout;
};

const md5 = (file) => crypto.createHash('md5').update(fs.readFileSync(file)).digest('hex');

/** One new folder in the Trash for each file, under the file's Drive name, so nothing there is replaced. */
function toTrash(file, name) {
  fs.renameSync(file, path.join(fs.mkdtempSync(path.join(os.homedir(), '.Trash', 'dw-video-')), name));
}

/** Drive allows two files with one name, so a name maps to every md5 listed under it. */
function listing(rclone, dest) {
  const byName = new Map();
  for (const line of rclone(['md5sum', dest]).split('\n')) {
    const found = line.match(/^([0-9a-f]{32}) {2}(.+)$/);
    if (found) byName.set(found[2], [...(byName.get(found[2]) || []), found[1]]);
  }
  return byName;
}

export function shipToDrive(dir, { rclone = runRclone, dest = DRIVE, trash = toTrash } = {}) {
  const { number, title } = JSON.parse(fs.readFileSync(path.join(dir, 'post.json'), 'utf8'));
  if (!number || !title || /[/\n]/.test(`${number}${title}`)) throw new Error('post.json needs a number and a title that can be a file name');
  const name = `${number} - ${title}`;
  const files = [
    ['video.mp4', `${name}.mp4`],
    ['cover.jpg', `${name} - cover.jpg`],
    ['caption.txt', `${name} - caption.txt`],
    ['contact-sheet.jpg', `${name} - contact sheet.jpg`],
  ].map(([local, remote]) => ({ local: path.join(dir, local), remote }));
  for (const f of files) {
    if (!fs.existsSync(f.local) || !fs.statSync(f.local).size) throw new Error(`nothing to ship: ${f.local} is missing or empty`);
    f.md5 = md5(f.local);
  }
  const same = (at, f) => (at.get(f.remote) || []).length > 0 && at.get(f.remote).every((sum) => sum === f.md5);
  const before = listing(rclone, dest);
  const taken = files.filter((f) => before.has(f.remote) && !same(before, f));
  if (taken.length) throw new Error(`a different file is already on Drive, nothing copied: ${taken.map((f) => f.remote).join(', ')}`);
  for (const f of files.filter((x) => !before.has(x.remote))) rclone(['copyto', f.local, `${dest}${f.remote}`]);
  const after = listing(rclone, dest);
  const wrong = files.filter((f) => !same(after, f));
  if (wrong.length) throw new Error(`Drive does not match, Mac copies kept: ${wrong.map((f) => f.remote).join(', ')}`);
  for (const f of files) trash(f.local, f.remote);
  // Only a work folder the renderer made (it holds its stage page) is removed.
  const work = path.join(dir, 'work');
  if (fs.existsSync(path.join(work, 'stage.html'))) fs.rmSync(work, { recursive: true });
  return files.map((f) => ({ name: f.remote, md5: f.md5 }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (!process.argv[2]) throw new Error('usage: ship_to_drive.mjs <video dir>');
    for (const f of shipToDrive(path.resolve(process.argv[2]))) console.log(`${f.md5}  ${f.name}`);
    console.log('on Drive and matched; Mac copies removed');
  } catch (e) {
    console.error(`STOP: ${e.message}`);
    process.exit(1);
  }
}
