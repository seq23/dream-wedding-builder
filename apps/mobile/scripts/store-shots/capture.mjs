// THE STORE SCREENS 6-10 (App Store) and 6-8 (Google Play), from the app's web preview of main
// (https://dream-wedding-app-preview.pages.dev, the same React Native screens as the store build). Screens 1-5 of both
// sets are the 27 Nov 2026 ones (../../store/app-store/README.md) and are not retaken here.
// App Store screens: 392 x 720 CSS at 3x = 1176 x 2160, the screen area of the store frame (compose.mjs).
// Google Play screens: 360 x 640 CSS at 3x = 1080 x 1920, used as they are, like phone-1..5.png.
// The preview's own "sample"/"switched off" notes are hidden (a store build never shows them), and on paid screens the
// offer button too, as for shot 5: the shot shows what a couple with the Full plan sees. Example vendors, dates and
// contacts are typed into the preview's own storage: role names only, no invented couple, no real business.
//
// NO PRICE IN SHOTS 8, 9 AND 10 (24 Dec 2026, Apple guideline 2.3.7). Nothing is edited out of a picture:
// - 8 and 9 come from a web build WITHOUT the preview flag (`npx expo export --platform web`, served with every path
//   falling back to index.html). No store answers there, so the app itself prints "paid once" with no figure.
// - 10 comes from the preview on a 360-wide screen (a common Android width, where the tab names still fit), at a scale that makes the
//   same 1176 x 2160, and where the price on the offer card sits below the fold.
// A shot marked noPrice is refused (PRICE_IN_VIEW) when any amount is on screen.
//   node scripts/store-shots/capture.mjs <out dir> <release web url> [preview url]
import { chromium } from 'playwright';
import fs from 'node:fs';

const out = process.argv[2], RELEASE = process.argv[3], U = process.argv[4] || 'https://dream-wedding-app-preview.pages.dev';
if (!out || !RELEASE) { console.error('usage: capture.mjs <out dir> <release web url> [preview url]'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const got = [], missed = [];
const b = await chromium.launch({ channel: 'chrome' });

const SEED = () => {
  localStorage.setItem('dw.wedding-date.v1', '2027-06-12');
  const own = [
    { id: 'own:1', payee: 'Venue', detail: 'Final balance', cents: 800000, date: '2027-06-05', method: 'Bank transfer', ownDate: true },
    { id: 'own:2', payee: 'Caterer', detail: 'Final headcount and balance', cents: 350000, date: '2027-06-07', method: 'Bank transfer', ownDate: true },
    { id: 'own:3', payee: 'Florist', detail: 'Balance', cents: 90000, date: '2027-06-09', method: 'Card', ownDate: true },
    { id: 'own:4', payee: 'Band', detail: 'Balance, cash on the day', cents: 120000, date: '2027-06-12', method: 'Cash', ownDate: true },
  ];
  localStorage.setItem('dw.payments.preview.v1', JSON.stringify({ own, edits: {} }));
  localStorage.setItem('dw.week.preview.v1', JSON.stringify({ who: {}, contacts: [
    { id: 'c1', name: 'Venue coordinator', phone: '(555) 010-2231', arrival: '2:00 pm', caller: 'Maid of honor' },
    { id: 'c2', name: 'Photographer', phone: '(555) 010-4410', arrival: '3:30 pm', caller: 'Best man' },
    { id: 'c3', name: 'Band leader', phone: '(555) 010-7782', arrival: '5:00 pm', caller: 'Venue coordinator' },
  ] }));
};
/** Hides the preview's own notes, and on a paid screen the offer button, the way shot 5 was made. */
const HIDE = (paid) => {
  const notes = [/^Sample of a paid screen/, /^Sample: this preview/, /^This is a preview of the app/, /^Preview only:/, /^Your browser opens printing/];
  if (paid) notes.push(/^See the full plan ›$/);
  const all = [...document.querySelectorAll('body *')];
  for (const re of notes) {
    const hits = all.filter((el) => re.test((el.innerText || '').trim())).filter((el) => ![...el.querySelectorAll('*')].some((c) => re.test((c.innerText || '').trim())));
    for (const el of hits) (el.closest('[role=link],[role=button],a') || el).style.display = 'none';
  }
};
async function capture(set, w, h, base = U, scale = 3) {
  if (!set.length) return;
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  const p = await ctx.newPage();
  await p.goto(base + '/feel', { waitUntil: 'networkidle' }); await p.evaluate(SEED);
  for (const s of set) {
    try {
      await p.goto(base + s.route, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
      if (s.then) await s.then(p);
      await p.evaluate(HIDE, !!s.paid); await p.waitForTimeout(400);
      const left = await p.evaluate(() => [/^Sample of a paid screen/, /buying is switched off/, /^Preview only/].filter((re) => [...document.querySelectorAll('body *')].some((e) => e.offsetParent && !e.children.length && re.test((e.innerText || '').trim()))).map(String));
      if (left.length) throw Error(`PREVIEW_NOTE_SHOWS ${left.join(' ')}`);
      if (s.noPrice) {
        const seen = await p.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => !e.children.length && /[$€£]\s?\d/.test(e.textContent || ''))
          .filter((e) => { const r = e.getBoundingClientRect(); return e.offsetParent && r.top < innerHeight && r.bottom > 0; }).map((e) => e.textContent.trim().slice(0, 60)));
        if (seen.length) throw Error(`PRICE_IN_VIEW ${seen.join(' | ')}`);
        if (!(await p.locator('body').innerText()).includes(s.noPrice)) throw Error(`WRONG_SCREEN no "${s.noPrice}"`);
      }
      await p.screenshot({ path: `${out}/${s.name}.png` });
      fs.writeFileSync(`${out}/${s.name}.txt`, await p.locator('body').innerText());
      got.push(s.name); console.log('SHOT', s.name);
    } catch (e) { missed.push(s.name); console.log('MISSED', s.name, e.message.split('\n')[0].slice(0, 200)); }
  }
  await ctx.close();
}
const SCREENS = [
  // The preview's one made-up week task sits on top; the sheet from "Who to call" down is the couple's own.
  { name: 'wedding-week', route: '/plan/wedding-week', paid: true, then: (p) => p.evaluate(() => {
    const el = [...document.querySelectorAll('body *')].find((e) => !e.children.length && (e.innerText || '').trim() === 'Who to call');
    el.scrollIntoView({ block: 'start' }); for (const s of document.querySelectorAll('*')) if (s.scrollTop > 0) s.scrollTop -= 14;
  }) },
  // The web preview draws the date as a browser date box; the iOS app draws the chosen date as a blue button
  // (src/WeddingDatePicker.tsx, plainDate: "Sat, Jun 12, 2027"). Show the iOS control, in the app's own button type.
  { name: 'date-moves', route: '/welcome', then: (p) => p.evaluate(() => {
    const input = document.querySelector('input[type=date]');
    const ref = [...document.querySelectorAll('body *')].find((e) => !e.children.length && /^I don’t have a date yet/.test((e.innerText || '').trim()));
    const cs = getComputedStyle(ref), d = document.createElement('div');
    d.textContent = 'Sat, Jun 12, 2027';
    Object.assign(d.style, { minHeight: '48px', display: 'flex', alignItems: 'center', fontFamily: cs.fontFamily, fontWeight: cs.fontWeight, fontSize: '16px', lineHeight: '20px', color: 'rgb(39, 71, 217)' });
    input.replaceWith(d);
  }) },
  { name: 'traditions', route: '/traditions', release: true, noPrice: 'Muslim nikah' },
  { name: 'print-copy', route: '/more/packet', release: true, noPrice: 'Print or send' },
  { name: 'full-plan', route: '/more/full-plan', small: true, noPrice: 'The planner’s whole system, without the planner’s fee' },
];
// ONLY=traditions,print-copy retakes just those.
const only = (process.env.ONLY || '').split(',').filter(Boolean);
const want = SCREENS.filter((s) => !only.length || only.includes(s.name));
await capture(want.filter((s) => !s.release && !s.small), 392, 720);
await capture(want.filter((s) => s.release), 392, 720, RELEASE);
// 360 x 661 at 3.268 is exactly 1176 x 2160, the size compose.mjs asks for.
await capture(want.filter((s) => s.small), 360, 661, U, 3.268);
await capture(want.filter((s) => ['wedding-week', 'date-moves', 'full-plan'].includes(s.name)).map((s) => ({ ...s, name: `play-${s.name}` })), 360, 640);
await b.close();
console.log(`captured ${got.length}${missed.length ? `; MISSED: ${missed.join(', ')}` : ''}`);
process.exit(got.length && !missed.length ? 0 : 1);
