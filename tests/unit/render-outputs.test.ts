// A render that fails must never leave files that look like a finished video (review of #421, 1 Jan 2027).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { OUTPUTS, finish } from '../../scripts/brand_social/render_chat.mjs';

const script = path.resolve(__dirname, '../../scripts/brand_social/render_chat.mjs');
const made: string[] = [];
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'render-')); made.push(d); return d; };
afterEach(() => { for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

/** A folder as an earlier, good render left it: every output and its work copy. */
const earlierRun = () => {
  const out = temp();
  fs.mkdirSync(path.join(out, 'work'));
  for (const dir of [out, path.join(out, 'work')]) for (const name of OUTPUTS) fs.writeFileSync(path.join(dir, name), 'earlier run');
  return out;
};
const left = (out: string) => OUTPUTS.filter((name) => fs.existsSync(path.join(out, name)));

describe('a render that stops after an earlier good run', () => {
  // The spec's photo is not in the empty assets folder, so the run stops before any browser or ffmpeg.
  const render = (out: string, ...more: string[]) => spawnSync(process.execPath,
    [script, path.resolve(__dirname, '../../scripts/brand_social/chats/52.json'), '--out', out, '--assets', temp(), ...more], { encoding: 'utf8' });

  it('leaves none of the earlier files behind', () => {
    const out = earlierRun();
    const r = render(out);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('STOP: asset missing');
    expect(left(out)).toEqual([]);
    expect(left(path.join(out, 'work'))).toEqual([]);
  });

  it('keeps them when only stills were asked for', () => {
    const out = earlierRun();
    expect(render(out, '--stills', '0').status).toBe(1);
    expect(left(out)).toEqual(OUTPUTS);
  });
});

describe('finishing a render', () => {
  const spec = { id: '99', title: 'A story', seconds: 12, post: { caption: 'c', pinnedComment: 'p', label: 'Dramatized story', sound: 's' } };
  const folders = () => {
    const out = temp();
    const work = path.join(out, 'work');
    fs.mkdirSync(work);
    for (const name of ['video.mp4', 'cover.png']) fs.writeFileSync(path.join(work, name), 'encoded');
    return { out, work };
  };
  // Stands in for ffmpeg: writes the file it was asked for, except the one named.
  const ffmpeg = (fails: string | null, how: 'throws' | 'writes nothing' = 'throws') => (_cmd: string, args: string[]) => {
    const file = args.at(-1) as string;
    if (fails && file.endsWith(fails)) { if (how === 'throws') throw new Error(`no ${fails}`); return; }
    fs.writeFileSync(file, 'made');
  };

  it('puts all five files in the folder once every one is made', () => {
    const { out, work } = folders();
    finish(spec, work, out, ffmpeg(null));
    expect(left(out)).toEqual(OUTPUTS);
    expect(JSON.parse(fs.readFileSync(path.join(out, 'post.json'), 'utf8'))).toMatchObject({ number: '99', title: 'A story' });
  });

  it('puts nothing there when the last step fails', () => {
    const { out, work } = folders();
    expect(() => finish(spec, work, out, ffmpeg('contact-sheet.jpg'))).toThrow('no contact-sheet.jpg');
    expect(left(out)).toEqual([]);
  });

  it('never puts the video there without the rest', () => {
    const { out, work } = folders();
    expect(() => finish(spec, work, out, ffmpeg('contact-sheet.jpg', 'writes nothing'))).toThrow();
    expect(fs.existsSync(path.join(out, 'video.mp4'))).toBe(false);
  });
});
