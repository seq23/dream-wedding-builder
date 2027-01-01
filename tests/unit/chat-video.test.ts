import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARD, THREAD, forbiddenInClip, longestStill, readSeconds, stillLimit, timelineProblems } from '../../scripts/brand_social/chat_checks.mjs';

const dir = path.resolve(__dirname, '../../scripts/brand_social/chats');
const specs = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
const spec52 = () => JSON.parse(fs.readFileSync(path.join(dir, '52.json'), 'utf8'));
const broken = (change: (s: any) => void) => { const s = spec52(); change(s); return timelineProblems(s); };
const spec53 = () => JSON.parse(fs.readFileSync(path.join(dir, '53.json'), 'utf8'));
const beat = (s: any, text: string) => s.beats.find((b: any) => b.text === text);

describe('chat video specs', () => {
  it('every committed spec passes its own rules and carries the label and the AI flags', () => {
    expect(specs.length).toBeGreaterThanOrEqual(2);
    for (const s of specs) {
      expect(timelineProblems(s), s.id).toEqual([]);
      expect(s.post, s.id).toMatchObject({ label: 'Dramatized story', isAiGenerated: true, isBrandOrganic: true, isBrandedContent: false });
      expect(s.beats.find((b: any) => b.screen === 'end'), s.id).toBeTruthy();
    }
  });

  it('names a beat that is held less than 1 s plus 0.35 s a word', () => {
    expect(broken((s) => { beat(s, 'obviously.').at = 13.4; })).toContain('beat at 13.4s ("obviously.") is held 0.50s, needs 1.35s');
    // Frame 0 is the hook and the message together: ten words, 4.5 s.
    expect(broken((s) => { beat(s, 'You two can wait.').at = 4.4; }).join()).toContain(`"Mom saw the ring. / Engaged? But it's your sister's year.") is held 4.40s, needs 4.50s`);
    expect(readSeconds('one')).toBeCloseTo(1.35);
    expect(readSeconds('a b c d e f g h i j')).toBeCloseTo(4.5);
  });

  it('refuses a banner that is taken down before it can be read', () => {
    expect(broken((s) => { s.beats.find((b: any) => b.banner === 'Him').for = 0.5; }).join()).toContain('is held 0.50s, needs 1.35s');
  });

  it('lets a burst land quickly only when all of it can still be read', () => {
    expect(timelineProblems(spec53())).toEqual([]);
    const slowed = spec53(); for (const b of slowed.beats) delete b.quick;
    expect(timelineProblems(slowed).join()).toContain('("YES") is held 0.50s, needs 1.35s');
    const rushed = spec53(); beat(rushed, "I'm in the car").at -= 0.5;
    expect(timelineProblems(rushed).join()).toContain(`("YES I'm crying what do I WEAR") is held 3.00s, needs 3.45s`);
    const together = spec53(); beat(together, "I'm crying").at = beat(together, 'YES').at;
    expect(timelineProblems(together).join()).toContain('two messages land together');
  });

  it('refuses a video with no hook, no message at frame 0 or no end card', () => {
    expect(broken((s) => { s.hook = ''; })).toContain('no hook line');
    expect(broken((s) => { s.beats.filter((b: any) => b.say && b.at === 0).forEach((b: any) => { b.at = 0.5; }); })).toContain('no message on screen at frame 0');
    expect(broken((s) => { s.beats = s.beats.filter((b: any) => b.screen !== 'end'); })).toContain('no end card');
    expect(broken((s) => { s.seconds -= 0.2; }).join()).toContain('("end card") is held 2.80s, needs 3.00s');
  });

  it('holds every planner view at least 2.5 s, before it scrolls and after', () => {
    const panned = (pan: number[]) => { const s = spec53(); s.app.find((a: any) => a.pan).pan = pan; return timelineProblems(s).join(); };
    expect(panned([13.4, 14.7])).toContain('("planner view added") is held 2.00s, needs 2.50s');
    expect(panned([12.4, 14.2])).toContain('("planner view added") is held 1.50s, needs 2.50s');
  });

  it("holds the app's own screens and the share sheet as long as a planner view", () => {
    const early = (s: any) => s.beats.find((b: any) => b.sheet);
    expect(broken((s) => { early(s).at -= 0.5; }).join()).toContain('("planner view app-packet.png") is held 2.00s, needs 2.50s');
    expect(broken((s) => { early(s).at += 0.5; }).join()).toContain('("picture") is held 2.00s, needs 2.50s');
  });

  it('refuses a file in a chat that was never seen leaving the app', () => {
    const why = 'lands in the chat without the app screen and the share sheet first';
    expect(timelineProblems(spec52())).toEqual([]);
    expect(broken((s) => { s.beats = s.beats.filter((b: any) => !b.sheet); }).join()).toContain(why);
    expect(broken((s) => { s.app = s.app.filter((a: any) => a.do !== 'phone'); }).join()).toContain(why);
    expect(broken((s) => { s.beats.find((b: any) => b.sheet).sheet.name = 'Another file'; }).join()).toContain(why);
    expect(broken((s) => { s.beats.find((b: any) => b.sheet).at = 22; }).join()).toContain(why);
  });

  it('holds the rolling credits long enough to read every line once', () => {
    // A shorter roll goes faster, so the first line leaves before it can be read.
    expect(broken((s) => { s.beats.find((b: any) => b.screen === 'end').at -= 4; }).join()).toMatch(/credit "Starring: Mom" is on screen [\d.]+s, needs 1\.70s/);
  });

  it('keeps the largest planner card inside the chat area, so the header never cuts it', () => {
    expect(CARD.maxHeight + 2 * CARD.bubblePad).toBeLessThanOrEqual(THREAD.height);
  });


  it('lets the picture stand still as long as the slowest read, and no longer', () => {
    expect(stillLimit(spec52())).toBeCloseTo(5);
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
