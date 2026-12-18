// Phase 5: the day-of handoff builder. The share link carries everything in its #fragment (never sent to a
// server), so these tests hold the parser to its limits and the link to a round trip.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  HANDOFF_LINK_MAX, HANDOFF_PRODUCT_IDS, LIMITS, decodeHandoff, emptyHandoff, encodeHandoff, handoffUrlFor,
  parseHandoff, sampleHandoff, sortedRun,
} from '@/lib/day-of-handoff';
import { deliveryEmailBody } from '@/lib/delivery-email';
import { productById } from '@/lib/products';

const b64url = (s: string) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

describe('parseHandoff', () => {
  it('never throws and returns an empty handoff for junk', () => {
    for (const junk of [null, undefined, 42, 'x', [], { run: 'nope' }]) expect(parseHandoff(junk)).toEqual(emptyHandoff());
  });
  it('caps rows and text, drops empty rows, strips control characters and rejects a bad date', () => {
    const run = Array.from({ length: LIMITS.run + 15 }, (_, i) => ({ time: '10:00', what: `Moment ${i}`, who: '', cue: '' }));
    const h = parseHandoff({
      couple: 'A\u0000na and Sam' + 'x'.repeat(500), date: '12/06/2027', venue: 'Hall',
      run: [{ time: '', what: '', who: '', cue: '' }, ...run],
      mustPlay: Array.from({ length: LIMITS.songs + 5 }, (_, i) => `Song ${i}`),
    });
    expect(h.couple).not.toMatch(/\u0000/);
    expect(h.couple.startsWith('A na and Sam')).toBe(true);
    expect(h.couple.length).toBeLessThanOrEqual(LIMITS.text);
    expect(h.date).toBe('');
    expect(h.run).toHaveLength(LIMITS.run);
    expect(h.run[0].what).toBe('Moment 0');
    expect(h.mustPlay).toHaveLength(LIMITS.songs);
    expect(parseHandoff({ date: '2027-06-12' }).date).toBe('2027-06-12');
  });
  it('the sample survives its own parser', () => {
    expect(parseHandoff(sampleHandoff())).toEqual(sampleHandoff());
  });
});

describe('sortedRun', () => {
  it('puts timed rows in order and keeps untimed rows after them', () => {
    const rows = [
      { time: '18:30', what: 'Dinner', who: '', cue: '' },
      { time: 'after toasts', what: 'Cake', who: '', cue: '' },
      { time: '16:00', what: 'Ceremony', who: '', cue: '' },
    ];
    expect(sortedRun(rows).map((r) => r.what)).toEqual(['Ceremony', 'Dinner', 'Cake']);
  });
});

describe('the share link', () => {
  it('round-trips through the compressed form', async () => {
    const link = await encodeHandoff(sampleHandoff());
    expect(link.startsWith('z')).toBe(true);
    expect(link.length).toBeLessThan(HANDOFF_LINK_MAX);
    expect(await decodeHandoff(`#h=${link}`)).toEqual(sampleHandoff());
  });
  it('reads the plain JSON form too', async () => {
    expect(await decodeHandoff('j' + b64url(JSON.stringify(sampleHandoff())))).toEqual(sampleHandoff());
  });
  it('a broken, unknown or oversized link reads as null, never as a half-filled sheet', async () => {
    expect(await decodeHandoff('')).toBeNull();
    expect(await decodeHandoff('#h=zNOT-DEFLATE')).toBeNull();
    expect(await decodeHandoff('qabc')).toBeNull();
    expect(await decodeHandoff('j' + 'A'.repeat(HANDOFF_LINK_MAX + 1))).toBeNull();
  });
});

describe('who gets the builder', () => {
  it('the Handoff Pack and the Operations Suite, and no other product', () => {
    expect(HANDOFF_PRODUCT_IDS).toEqual(['day-of-handoff-pack', 'operations-suite']);
    expect(handoffUrlFor('operations-suite', 'https://weddingplannerfree.com/api/download/abc.def')).toBe('https://weddingplannerfree.com/day-of-handoff?t=abc.def');
    expect(handoffUrlFor('budget-spreadsheet', 'https://weddingplannerfree.com/api/download/abc.def')).toBe('');
    expect(handoffUrlFor(undefined, 'https://weddingplannerfree.com/api/download/abc.def')).toBe('');
  });
  it('the suite order email carries the handoff button; a single tool email does not', () => {
    const suite = productById('operations-suite')!;
    const budget = productById('budget-spreadsheet')!;
    const url = 'https://weddingplannerfree.com/api/download/abc.def';
    expect(deliveryEmailBody(suite.name, url)).toContain('/day-of-handoff?t=abc.def');
    expect(deliveryEmailBody(budget.name, url)).not.toContain('day-of-handoff');
  });
  it('the API route checks the entitlement before it answers', () => {
    const src = fs.readFileSync('app/api/day-of-handoff/[token]/route.ts', 'utf8');
    expect(src).toContain('verifyDownloadToken');
    expect(src).toContain('HANDOFF_PRODUCT_IDS');
    expect(src).toMatch(/no-store/);
  });
  it('the builder and the shared view are kept out of search', () => {
    expect(fs.readFileSync('app/robots.txt/route.ts', 'utf8')).toContain("'/day-of-handoff'");
    expect(fs.readFileSync('app/day-of-handoff/view/layout.tsx', 'utf8')).toMatch(/index:\s*false/);
  });
});
