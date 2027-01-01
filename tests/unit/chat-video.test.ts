import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { forbiddenInClip, longestStill, readSeconds, timelineProblems } from '../../scripts/brand_social/chat_checks.mjs';

const dir = path.resolve(__dirname, '../../scripts/brand_social/chats');
const specs = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
const spec52 = () => JSON.parse(fs.readFileSync(path.join(dir, '52.json'), 'utf8'));
const broken = (change: (s: any) => void) => { const s = spec52(); change(s); return timelineProblems(s); };

describe('chat video specs', () => {
  it('every committed spec passes its own rules and carries the label and the AI flags', () => {
    expect(specs.length).toBeGreaterThanOrEqual(2);
    for (const s of specs) {
      expect(timelineProblems(s), s.id).toEqual([]);
      expect(s.post, s.id).toMatchObject({ label: 'Dramatized story', isAiGenerated: true, isBrandOrganic: true, isBrandedContent: false });
      expect(s.beats.find((b: any) => b.screen === 'end'), s.id).toBeTruthy();
    }
  });

  it('refuses a message that leaves before it can be read', () => {
    expect(broken((s) => { s.beats.find((b: any) => b.text === 'obviously.').at = 9.0; }).join()).toContain('"obviously." is on screen 0.40s');
  });

  it('refuses a banner that is taken down before it can be read', () => {
    expect(broken((s) => { s.beats.find((b: any) => b.banner === 'Him').for = 0.5; }).join()).toContain('is on screen 0.50s');
  });

  it('refuses a video with no hook, no message at frame 0, no end card or the wrong length', () => {
    expect(broken((s) => { s.hook = ''; })).toContain('no hook line');
    expect(broken((s) => { s.beats.filter((b: any) => b.say && b.at === 0).forEach((b: any) => { b.at = 0.5; }); })).toContain('no message on screen at frame 0');
    expect(broken((s) => { s.beats = s.beats.filter((b: any) => b.screen !== 'end'); })).toContain('no end card');
    expect(broken((s) => { s.seconds = 24.5; })).toContain('length 24.5s is outside 18 to 24 s');
    expect(broken((s) => { s.seconds = 17.9; }).join()).toContain('outside 18 to 24 s');
  });

  it('refuses a planner scroll that is cut away before the line can be read', () => {
    expect(broken((s) => { s.app.find((a: any) => a.pan).pan = [11.9, 13.5]; }).join()).toContain('holds 0.90s');
  });

  it('caps the read time of a long message at 3 s', () => {
    expect(readSeconds('one')).toBeCloseTo(1.05);
    expect(readSeconds('a b c d e f g h i j k l m')).toBe(3);
  });
});

describe('what the planner recording may never show', () => {
  const clip = { y: 1000, height: 240 };
  const at = (text: string, top: number) => forbiddenInClip([{ text, top, bottom: top + 20 }], clip);

  it('flags the lock box, a price and an email ask inside the filmed rectangle', () => {
    for (const text of ['$9', '🔒 Full plan', 'More in the full plan', 'Email me my plan', 'email field']) expect(at(text, 1100), text).toHaveLength(1);
    expect(at('$9', 990)).toHaveLength(1);
  });

  it('allows the same words outside it, and the planner promising to ask for no email', () => {
    expect(at('$9', 1240)).toEqual([]);
    expect(at('$9', 980)).toEqual([]);
    expect(at('Your tasks, dated back from your wedding day. No account, no email.', 1100)).toEqual([]);
  });
});

describe('a picture that stands still', () => {
  it('measures the longest run of identical frames', () => {
    expect(longestStill([true, false, false, true, false], 1)).toBe(3);
    expect(longestStill([true, ...Array(90).fill(false)], 30)).toBeGreaterThan(3);
    expect(longestStill([true, true, true], 30)).toBeCloseTo(1 / 30);
  });
});
