// THE STORE SCREENS, taken from the app itself: a web export of this commit (the same React Native
// screens as the store build, without the preview flag, so no store answers and no price is drawn).
// One story in every picture: a backyard garden supper in Nashville, 80 guests, 16 October 2027.
// Vendors and contacts are role names only: no invented couple, no real business.
// The owner's screens are seeded with the real paid content, fetched by fetch-content.mjs into a
// folder outside this public repo.
//   DW_STORE_CAPTURE=1 npx expo export --platform web --output-dir <dist>
//   node scripts/store-shots/capture.mjs <dist> <content dir> <screens out dir>
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
import { EXAMPLE_PAYMENTS } from './examples.mjs';

const [dist, content, out] = process.argv.slice(2);
if (!dist || !content || !out) { console.error('usage: capture.mjs <web export> <content dir> <out dir>'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });

// 320 CSS wide and shown large, so the words are readable at thumbnail size. The phone frame in
// compose.mjs draws the status bar above these 660 points.
const VIEW = { width: 320, height: 660 }, SCALE = 3.25;
const TODAY = '2027-01-04';
const NOW = new Date(`${TODAY}T23:00:00-06:00`);
const WEDDING = '2027-10-16';

const read = name => JSON.parse(fs.readFileSync(path.join(content, name), 'utf8'));
// Every tradition pack fetch-content.mjs wrote: an owner has them all.
const PACKS = fs.readdirSync(content).filter(f => /^pack-.+\.json$/.test(f)).sort();
if (!PACKS.length) { console.error('CONTENT_NOT_READ: no tradition pack in the content folder'); process.exit(1); }
const archive = (id, name) => {
  const bytes = fs.readFileSync(path.join(content, name));
  return { id, byteLength: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
};
const WEEK = { who: {}, contacts: [
  { id: 'c1', name: 'Venue manager', phone: '(615) 555-0142', arrival: '2:00 pm', caller: 'Maid of honor' },
  { id: 'c2', name: 'Caterer lead', phone: '(615) 555-0178', arrival: '3:30 pm', caller: 'Best man' },
] };
// She is on schedule: every task that was due before today is ticked, so no picture shows anything overdue.
function onSchedule() {
  const daysLeft = (Date.parse(WEDDING) - Date.parse(TODAY)) / 86400000;
  const due = read('full-plan.json').tasks.filter(t => t.daysBefore > daysLeft);
  return { done: Object.fromEntries(due.map(t => [`${t.window}::${t.text}`, `${TODAY}T18:00:00.000Z`])), custom: [], identityVersion: 1 };
}
function ownerStorage() {
  const json = JSON.stringify;
  return {
    'dw-plan-progress': json(onSchedule()),
    'dw.wedding-date.v1': WEDDING,
    // She has already answered the reminder offer, so the plan opens on the plan.
    'dw.reminders.choice.v1': 'off',
    'dw.billing.events.v1': json({ firstEventId: 'e1', events: [{ id: 'e1', name: 'Our wedding', date: WEDDING, dateChanges: 0, fullPlan: true }], extras: ['printables', 'day_of_kit'] }),
    'dw.billing.active-event.v1': 'e1',
    'dw.billing.downloads.v1': json({ version: 1, userId: `$RCAnonymousID:${'0123456789abcdef'.repeat(2)}`, list: read('full-plan.json'), packs: PACKS.map(read),
      archives: { printables: archive('printables', 'printables.zip'), 'day-of-kit': archive('day-of-kit', 'day-of-kit.zip') }, purchasedExtras: ['printables', 'day_of_kit'] }),
    'dw.payments.v1': json({ own: EXAMPLE_PAYMENTS, edits: {} }),
    'dw.sharing.payments.v1': json({ e1: { own: EXAMPLE_PAYMENTS, edits: {} } }),
    'dw.week.v1': json(WEEK),
    'dw.sharing.week.v1': json({ e1: WEEK }),
  };
}

// What a bride who has bought nothing sees: the checklist, the date and the reminder question answered.
const freeStorage = () => ({ 'dw.wedding-date.v1': WEDDING, 'dw.reminders.choice.v1': 'off', 'dw-plan-progress': JSON.stringify(onSchedule()) });
/** Opens the months she is in now, so no date above today's is on the screen, with that tab whole
 * at the left of the strip. */
async function thisWindow(page) {
  await page.getByText(/Do these next/).first().waitFor({ timeout: 20000 });
  const tab = page.getByRole('tab', { name: /^9 (to 6 )?months before/ }).filter({ visible: true }).first();
  await tab.click();
  await page.waitForTimeout(500);
  await tab.evaluate(el => el.scrollIntoView({ inline: 'start', block: 'nearest', behavior: 'instant' }));
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const root = path.resolve(dist);
const server = http.createServer((req, res) => {
  const asked = path.join(root, path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  const file = asked.startsWith(root) && fs.existsSync(asked) && fs.statSync(asked).isFile() ? asked : path.join(root, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch(process.env.DW_BROWSER_CHANNEL ? { channel: process.env.DW_BROWSER_CHANNEL } : {});

async function open(route, storage = {}) {
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: SCALE, colorScheme: 'light', locale: 'en-US', timezoneId: 'America/Chicago', isMobile: true, hasTouch: true });
  await context.clock.setFixedTime(NOW);
  await context.addInitScript(values => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
  }, storage);
  // Nothing leaves this machine: no server answers a capture.
  await context.route(url => url.origin !== base, r => r.abort());
  const page = await context.newPage();
  await page.goto(base + route, { waitUntil: 'networkidle' });
  // A phone's own header sets "← Back" in from the edge; the web build these are taken from does not.
  await page.addStyleTag({ content: '[aria-label="Back"]{margin-left:16px}' });
  return page;
}
const settle = async page => { await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(900); };
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).first();
/** Puts the element's top near the top of the screen, inside whatever scrolls. */
const toTop = (locator, gap = 14) => locator.evaluate((el, by) => {
  el.scrollIntoView({ block: 'start', behavior: 'instant' });
  for (let box = el.parentElement; box; box = box.parentElement) if (box.scrollHeight > box.clientHeight + 1 && box.scrollTop > 0) { box.scrollTop -= by; break; }
}, gap);
/** Saves the screen only if the words that make the picture's point are on it. */
async function shot(page, id, expected) {
  await settle(page);
  for (const words of expected) {
    const found = page.getByText(words, { exact: false }).filter({ visible: true }).first();
    await found.waitFor({ timeout: 15000 });
    const box = await found.boundingBox();
    // Whole pixels: a heading scrolled to the very top can measure a third of a pixel above it.
    if (!box || Math.round(box.y) < 0 || Math.round(box.y + box.height) > page.viewportSize().height) throw Error(`"${words}" is not on the screen (top ${box?.y}, bottom ${box && box.y + box.height}, screen ${page.viewportSize().height})`);
  }
  await page.screenshot({ path: path.join(out, `${id}.png`) });
  fs.writeFileSync(path.join(out, `${id}.txt`), await page.evaluate(() => document.body.innerText));
  console.log(`captured ${id}`);
}
async function idea(page) {
  await page.getByRole('radio', { name: 'I have an idea' }).click();
  await page.getByLabel('Your wedding in your own words').fill('A backyard garden supper: string lights, long tables, food from people we love');
  await page.getByLabel('Wedding date').fill(WEDDING);
  await button(page, /If you already know some things/).click();
  await page.getByLabel('Town or city').fill('Nashville');
  await page.getByLabel('About how many guests').fill('80');
  await button(page, 'Continue · step 1 of 4 ›').click();
  await button(page, 'Continue · step 2 of 4 ›').waitFor();
}

const SHOTS = {
  async described() {
    const page = await open('/feel');
    await idea(page);
    await shot(page, 'described', []);
  },
  async keep() {
    const page = await open('/feel');
    await idea(page);
    await button(page, 'Continue · step 2 of 4 ›').click();
    await button(page, 'Continue · step 3 of 4 ›').waitFor();
    await page.getByRole('radio').first().click();
    await shot(page, 'keep', []);
  },
  async love() {
    const page = await open('/feel');
    await page.getByRole('radio', { name: 'I don’t know yet' }).click();
    const day = page.getByLabel('Wedding date');
    await day.fill(WEDDING);
    await day.blur();
    for (const name of ['Fall', 'Outdoors', 'Relaxed', 'Garden']) {
      const chip = page.getByRole('checkbox', { name }).or(page.getByRole('radio', { name })).first();
      if (await chip.count()) await chip.click();
    }
    await toTop(page.getByRole('radiogroup').first());
    await shot(page, 'love', ['I don’t know yet']);
  },
  async plan() {
    const page = await open('/plan', freeStorage());
    await thisWindow(page);
    for (const task of ['Book the photographer and the caterer', 'Book the band or DJ']) {
      await page.getByText(task).filter({ visible: true }).last().click();
      await page.getByText(`✓ ${task}`).first().waitFor();
    }
    await toTop(page.getByText(/Do these next/).first());
    await shot(page, 'plan', ['Do these next', '✓ Book the photographer', '✓ Book the band']);
  },
  async payments() {
    const page = await open('/payments', ownerStorage());
    await page.getByText('Caterer').first().waitFor({ timeout: 20000 });
    await shot(page, 'payments', ['Caterer']);
  },
  async traditions() {
    const page = await open('/traditions', ownerStorage());
    await button(page, /^Hindu/).click();
    await page.getByText('Tasks in this pack').waitFor();
    await shot(page, 'traditions', ['Tasks in this pack']);
  },
  async week() {
    const page = await open('/plan/wedding-week', ownerStorage());
    await page.getByText(/Venue manager/).first().waitFor({ timeout: 20000 });
    await toTop(page.getByText('Who to call', { exact: true }).first(), 14);
    await shot(page, 'week', ['Venue manager', 'Caterer lead']);
  },
  async kits() {
    const page = await open('/more', ownerStorage());
    const row = button(page, 'Open my printables ›');
    await row.waitFor({ timeout: 20000 });
    await toTop(row, 12);
    await shot(page, 'kits', ['Open my printables']);
  },
  // Two real screens for "Date moved? So does your whole plan": the date she changes, then her
  // re-dated plan. The date screen is cut to its date box and save button.
  async date() {
    const page = await open('/welcome', freeStorage());
    const field = page.getByLabel('Wedding date');
    await field.waitFor({ timeout: 20000 });
    await field.fill('2027-11-13');
    await field.blur();
    await settle(page);
    const save = button(page, 'Save this date ›');
    const a = await field.boundingBox(), b = await save.boundingBox();
    await page.screenshot({ path: path.join(out, 'date-field.png'), clip: { x: 0, y: a.y - 14, width: VIEW.width, height: b.y + b.height - a.y + 28 } });
    await save.click();
    await thisWindow(page);
    await toTop(page.getByText(/Do these next/).first());
    await shot(page, 'date-plan', ['Do these next']);
  },
  // The finished hand-over copy, as the app prints it.
  async packet() {
    const page = await open('/more/packet', ownerStorage());
    const send = button(page, /^Print or send/);
    await send.waitFor({ timeout: 20000 });
    const [sheet] = await Promise.all([page.context().waitForEvent('page'), send.click()]);
    await sheet.waitForLoadState('domcontentloaded');
    // The printed copy is a paper page, not a phone screen: it names no viewport, so a phone context zooms it
    // differently from one machine to the next and cut its lines off on GitHub. It is drawn here at the
    // width the approved picture has (627), outside phone emulation, at every other shot's pixel width.
    const paper = { width: 627, height: Math.round(627 * VIEW.height / VIEW.width) };
    const desk = await browser.newContext({ viewport: paper, deviceScaleFactor: VIEW.width * SCALE / paper.width, colorScheme: 'light', locale: 'en-US' });
    await desk.route('**', r => r.abort());
    const printed = await desk.newPage();
    await printed.setContent(await sheet.content());
    await printed.evaluate(() => { const h = [...document.querySelectorAll('h1,h2,h3')].find(el => el.textContent.includes('9 to 6 months before')); h?.scrollIntoView({ block: 'start' }); });
    if (await printed.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) throw Error('the printed copy is cut off at the right');
    await shot(printed, 'packet', ['9 to 6 months before']);
  },
};

const only = process.env.DW_SHOTS?.split(',');
const failed = [];
for (const [id, run] of Object.entries(SHOTS)) {
  if (only && !only.includes(id)) continue;
  try { await run(); } catch (error) {
    failed.push(id);
    console.error(`SHOT_FAILED ${id}: ${String(error.message ?? error).split('\n')[0]}`);
    const last = browser.contexts().at(-1)?.pages().at(-1);
    if (last) {
      await last.screenshot({ path: path.join(out, `failed-${id}.png`) }).catch(() => {});
      if (!process.env.CI) console.error((await last.evaluate(() => document.body.innerText).catch(() => '')).replace(/\n+/g, ' | ').slice(0, 400));
    }
  }
  for (const context of browser.contexts()) await context.close();
}
await browser.close();
server.close();
if (failed.length) { console.error(`CAPTURE_INCOMPLETE: ${failed.join(', ')}`); process.exit(1); }
