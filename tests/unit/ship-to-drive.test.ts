import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { shipToDrive } from '../../scripts/brand_social/ship_to_drive.mjs';

// This tool removes the Mac copy of a finished video, so every way Drive can be wrong is a case.
const DEST = 'drive:dw/';
const NAMES = ['52 - Mom saw the ring.mp4', '52 - Mom saw the ring - cover.jpg', '52 - Mom saw the ring - caption.txt', '52 - Mom saw the ring - contact sheet.jpg'];
const LOCAL = ['video.mp4', 'cover.jpg', 'caption.txt', 'contact-sheet.jpg'];
const sum = (data: string) => crypto.createHash('md5').update(data).digest('hex');
let dir = '';
let bin = '';
const trash = (file: string, name: string) => fs.renameSync(file, path.join(bin, name));

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ship-'));
  bin = fs.mkdtempSync(path.join(os.tmpdir(), 'bin-'));
  fs.writeFileSync(path.join(dir, 'post.json'), JSON.stringify({ number: '52', title: 'Mom saw the ring' }));
  for (const f of LOCAL) fs.writeFileSync(path.join(dir, f), `bytes of ${f}`);
  fs.mkdirSync(path.join(dir, 'work'));
  fs.writeFileSync(path.join(dir, 'work', 'stage.html'), 'x');
});
afterEach(() => {
  for (const d of [dir, bin]) fs.rmSync(d, { recursive: true, force: true });
});

function drive(start: Record<string, string> = {}, opts: { corrupt?: boolean; listFails?: boolean } = {}) {
  const files = new Map(Object.entries(start));
  const copied: string[] = [];
  const rclone = (args: string[]) => {
    if (args[0] === 'md5sum') {
      if (opts.listFails) throw new Error('rclone md5sum failed: no network');
      return [...files].map(([name, data]) => `${sum(data)}  ${name}`).join('\n');
    }
    const name = args[2].slice(DEST.length);
    copied.push(name);
    files.set(name, opts.corrupt ? 'half a file' : fs.readFileSync(args[1], 'utf8'));
    return '';
  };
  return { rclone, files, copied };
}
const kept = () => LOCAL.filter((f) => fs.existsSync(path.join(dir, f)));

describe('ship a finished video to Drive', () => {
  it('uploads all four under the number and title, then moves the Mac copies to the Trash and removes the work folder', () => {
    const d = drive({ '51 - old.mp4': 'other' });
    shipToDrive(dir, { rclone: d.rclone, dest: DEST, trash });
    expect(d.copied).toEqual(NAMES);
    expect(kept()).toEqual([]);
    expect(fs.readdirSync(bin).sort()).toEqual([...NAMES].sort());
    expect(fs.existsSync(path.join(dir, 'work'))).toBe(false);
    expect(d.files.get('51 - old.mp4')).toBe('other');
  });

  it('keeps every Mac copy when Drive holds different bytes after the copy', () => {
    const d = drive({}, { corrupt: true });
    expect(() => shipToDrive(dir, { rclone: d.rclone, dest: DEST, trash })).toThrow(/does not match/);
    expect(kept()).toEqual(LOCAL);
    expect(fs.existsSync(path.join(dir, 'work'))).toBe(true);
  });

  it('copies and removes nothing when Drive cannot be listed', () => {
    const d = drive({}, { listFails: true });
    expect(() => shipToDrive(dir, { rclone: d.rclone, dest: DEST, trash })).toThrow(/no network/);
    expect(d.copied).toEqual([]);
    expect(kept()).toEqual(LOCAL);
  });

  it('never overwrites a different file that already has the name', () => {
    const d = drive({ [NAMES[0]]: 'the older cut' });
    expect(() => shipToDrive(dir, { rclone: d.rclone, dest: DEST, trash })).toThrow(/already on Drive/);
    expect(d.copied).toEqual([]);
    expect(d.files.get(NAMES[0])).toBe('the older cut');
    expect(kept()).toEqual(LOCAL);
  });

  it('does not upload a video that has a piece missing', () => {
    fs.rmSync(path.join(dir, 'caption.txt'));
    const d = drive();
    expect(() => shipToDrive(dir, { rclone: d.rclone, dest: DEST, trash })).toThrow(/missing or empty/);
    expect(d.copied).toEqual([]);
    expect(fs.existsSync(path.join(dir, 'video.mp4'))).toBe(true);
  });

  it('leaves a work folder the renderer did not make', () => {
    fs.rmSync(path.join(dir, 'work', 'stage.html'));
    fs.writeFileSync(path.join(dir, 'work', 'notes.txt'), 'mine');
    const d = drive();
    shipToDrive(dir, { rclone: d.rclone, dest: DEST, trash });
    expect(fs.existsSync(path.join(dir, 'work', 'notes.txt'))).toBe(true);
  });
});
