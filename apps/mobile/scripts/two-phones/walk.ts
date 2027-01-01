// TWO PHONES, ONE PLAN (docs/app-sharing-protocol.md): the app's Release build on two iPhone Simulators, both
// against the real sharing server on this machine (server.ts). Each phone ticks a different task while the
// server is down; when it comes back both phones must hold both ticks, say who made each, and then stay quiet.
// It runs only on a build made with test-build.patch (device-gate.yml, job two-phones), and it refuses to run
// otherwise, so it can never reach the live site. Every name and task is TEST data.
//
//   tsx scripts/two-phones/walk.ts <udid A> <udid B> <path to the .app> <folder for pictures>
//
// Exit 0: both phones kept everything. 1: the app did the wrong thing (LOST: or WRONG:). 2: the walk could not be made.
import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppFail, Sim, TestError, Ui, appIds, find, sleep, type El } from '@seq23/device-gate';
import { TABS } from '../../src/screens';
import { shareClient } from '../../src/sharing/client';
import { SHARE_ORIGIN, inviteLink } from '../../src/sharing/crypto';
import { sharingSession, type SharedPlan } from '../../src/sharing/session';
import { anon } from '../../test/shareServer';
import { cleanInstall } from './install';

const SERVER = 'http://127.0.0.1:8787';
const EVENT = 'TEST Two Phones Wedding';
const FLORIST = 'TEST book florist';
const CATERER = 'TEST call caterer';
const BUSY = 'Sharing is busy. Your changes are safe on this phone.';
const PARTNER = /Ticked by your partner/;

const [udidA, udidB, app, out] = process.argv.slice(2);
if (!udidA || !udidB || !app || !out) { console.error('usage: walk.ts <udid A> <udid B> <app> <pictures folder>'); process.exit(2); }
if (SHARE_ORIGIN !== SERVER) { console.error(`NAMED STOP [TWO_PHONES_NOT_PATCHED] this build talks to ${SHARE_ORIGIN}: apply scripts/two-phones/test-build.patch first`); process.exit(2); }
mkdirSync(out, { recursive: true });

const LAYOUT = { tabs: TABS.flatMap((t, i) => [t.label, `${t.label}, tab, ${i + 1} of ${TABS.length}`]) };

function phone(name: 'A' | 'B', udid: string) {
  const log = (line: string) => console.log(`${name}: ${line}`);
  const sim = new Sim(udid, appIds(app), log);
  return { name, sim, ui: new Ui(sim, join(out, name), log, LAYOUT) };
}
type Phone = ReturnType<typeof phone>;

/** A clean install whose saved data is written before the first launch (the device gate's own way). */
function seed(p: Phone, entries: Record<string, string>) {
  cleanInstall(p.sim, app, p.name);
  const dir = join(p.sim.container(), 'Library', 'Application Support', p.sim.ids.bundleId, 'RCTAsyncLocalStorage_V1');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(entries));
}
function relaunch(p: Phone) { p.sim.terminate(); p.sim.launch(); shared(p); }
/** The shared plan is on screen (its own name is only ever shown from the shared copy). */
function shared(p: Phone) { p.ui.waitFor(els => find(els, EVENT), 120_000, `phone ${p.name} to show the shared plan`); }

const rowOf = (task: string) => new RegExp(`[○✓] ${task}`);
function row(p: Phone, task: string): El {
  const hit = p.ui.seek(rowOf(task));
  if (!hit) throw new AppFail(`LOST: phone ${p.name} has no row for "${task}"`);
  return hit;
}
const ticked = (el: El) => el.text.includes('✓');

let seen = 0;
let shots = 0;
function picture(p: Phone, name: string) { p.sim.screenshot(join(out, `${String(++shots).padStart(2, '0')}-${p.name}-${name}.png`)); }
/** One thing the screen must show right now. `wrong` is what it means when it does not. */
function must(ok: boolean, wrong: string) {
  if (!ok) throw new AppFail(wrong);
  seen++;
  console.log(`ok ${seen}`);
}
/** Waits for the other phone's tick to arrive. */
async function arrives(p: Phone, task: string) {
  const end = Date.now() + 90_000;
  while (!ticked(row(p, task))) {
    if (Date.now() > end) throw new AppFail(`LOST: the tick on "${task}" never reached phone ${p.name}`);
    await sleep(2000);
  }
  seen++;
  console.log(`ok ${seen}: "${task}" reached phone ${p.name}`);
}

const control = async (path: string) => {
  const answer = await fetch(`${SERVER}/__test/${path}`);
  if (!answer.ok) throw new TestError(`the test server answered ${answer.status} to ${path}`);
  return answer.text();
};
async function revision(): Promise<number> {
  const rows = JSON.parse(await control('rows')) as { revision: number }[];
  if (rows.length !== 1) throw new TestError(`the test server holds ${rows.length} shared plans, not 1`);
  return rows[0].revision;
}
async function newerThan(before: number, what: string) {
  const end = Date.now() + 90_000;
  while (await revision() <= before) {
    if (Date.now() > end) throw new AppFail(`LOST: ${what} never reached the server`);
    await sleep(2000);
  }
}

/** Phone A invites: the app's own session code makes the share, and its saved data becomes phone A's. */
async function invite(date: string) {
  const saved = new Map<string, string>();
  const storage = {
    getItem: async (key: string) => saved.get(key) ?? null,
    setItem: async (key: string, value: string) => { saved.set(key, value); },
    removeMany: async (keys: string[]) => { for (const key of keys) saved.delete(key); },
  };
  const task = (id: string, text: string) => ({ id, window: '12-plus', text, daysBefore: 365, owner: '', kind: 'task' as const });
  const plan: SharedPlan = {
    event: { id: 'test-two-phones', name: EVENT, date },
    list: { windows: [{ id: '12-plus', label: '12+ months before' }], tasks: [task('florist', FLORIST), task('caterer', CATERER)] },
    ticks: {},
    joined: false,
  };
  const session = sharingSession(storage, shareClient(length => new Uint8Array(randomBytes(length))), 'a'.repeat(32), async () => ({ plan, buyer: anon(1) }));
  const made = await session.invite();
  if (!made) throw new TestError('no share was made');
  return { link: inviteLink(made.link), entries: Object.fromEntries(saved) };
}

async function walk(a: Phone, b: Phone) {
  const later = new Date(Date.now() + 400 * 86_400_000);
  const date = `${later.getFullYear()}-${String(later.getMonth() + 1).padStart(2, '0')}-${String(later.getDate()).padStart(2, '0')}`;
  const phoneData = { 'dw.wedding-date.v1': date, 'dw.reminders.choice.v1': 'off' };
  const { link, entries } = await invite(date);

  // Finish both installs before either app starts competing for simulator resources.
  seed(a, { ...entries, ...phoneData, 'dw.sharing.actor.v1': 'a'.repeat(32) });
  seed(b, phoneData);

  // 1. Phone A opens its shared plan.
  a.sim.launch();
  shared(a);
  must(!ticked(row(a, FLORIST)) && !ticked(row(a, CATERER)), 'WRONG: phone A starts with a task already ticked');

  // 2. Phone B opens the invite link and joins.
  b.sim.launch();
  b.ui.waitFor(els => els.length > 3, 120_000, 'phone B to open');
  const url = new URL(link);
  b.sim.openUrl(`dreamwedding://two-phones?id=${url.searchParams.get('id')}${url.hash}`);
  const first = b.ui.waitFor(els => find(els, 'Join this plan') ?? find(els, /^Open$/), 60_000, 'the invite to open on phone B')!;
  if (/^Open$/i.test(first.text)) { // iOS asks before handing a link to an app
    b.ui.tap(/^Open$/);
    b.ui.waitFor(els => find(els, 'Join this plan'), 60_000, 'the invite to open on phone B');
  }
  picture(b, 'invited');
  b.ui.tap('Join this plan');
  shared(b);
  must(!ticked(row(b, FLORIST)) && !ticked(row(b, CATERER)), 'WRONG: phone B joins to a task already ticked');
  picture(b, 'joined');

  relaunch(a);
  await sleep(8000); // phone A takes in that phone B joined
  relaunch(b);
  await sleep(8000);

  // 3. The server goes down. Each phone ticks its own task.
  await control('outage?on=1');
  const before = await revision();
  a.ui.tap(rowOf(FLORIST));
  b.ui.tap(rowOf(CATERER));
  await sleep(12_000); // the sync 5 seconds after an edit meets the outage
  relaunch(a);
  relaunch(b);
  must(ticked(row(a, FLORIST)), `LOST: phone A forgot "${FLORIST}", ticked while sharing was down`);
  must(ticked(row(b, CATERER)), `LOST: phone B forgot "${CATERER}", ticked while sharing was down`);
  must(await revision() === before, 'WRONG: the server changed while it was down');
  await sleep(8000);
  a.ui.tap(/Two phones ›/);
  a.ui.waitFor(els => find(els, BUSY), 30_000, `phone A to say "${BUSY}"`, false);
  must(!!a.ui.seek(BUSY), `WRONG: with the server down, the Two phones screen does not say "${BUSY}"`);
  picture(a, 'busy');
  a.sim.terminate();
  b.sim.terminate();

  // 4. The server comes back: A sends first, then B, whose own tick the server has never seen.
  await control('outage?on=0');
  a.sim.launch();
  shared(a);
  await newerThan(before, `phone A's tick on "${FLORIST}"`);
  b.sim.launch();
  shared(b);
  await arrives(b, FLORIST);
  must(ticked(row(b, CATERER)), `LOST: phone B's own tick on "${CATERER}" was dropped when phone A's arrived`);
  picture(b, 'both');
  relaunch(a);
  await arrives(a, CATERER);
  must(ticked(row(a, FLORIST)), `LOST: phone A's own tick on "${FLORIST}" was dropped when phone B's arrived`);
  picture(a, 'both');

  // 5. Each phone says which tick was the partner's, and never calls its own that.
  must(PARTNER.test(row(a, CATERER).text), `WRONG: phone A does not say the partner ticked "${CATERER}"`);
  must(!PARTNER.test(row(a, FLORIST).text), `WRONG: phone A says the partner ticked its own "${FLORIST}"`);
  must(PARTNER.test(row(b, FLORIST).text), `WRONG: phone B does not say the partner ticked "${FLORIST}"`);
  must(!PARTNER.test(row(b, CATERER).text), `WRONG: phone B says the partner ticked its own "${CATERER}"`);

  // 6. The two settle: with nothing edited, nothing more is written.
  relaunch(a);
  relaunch(b);
  await sleep(20_000);
  const settled = await revision();
  await sleep(75_000); // past the once-a-minute sync on both phones
  must(await revision() === settled, 'WRONG: the two phones keep writing to each other with nothing changed');
  must(ticked(row(a, FLORIST)) && ticked(row(a, CATERER)), 'LOST: a tick left phone A after both settled');
  must(ticked(row(b, FLORIST)) && ticked(row(b, CATERER)), 'LOST: a tick left phone B after both settled');
}

async function main() {
  const a = phone('A', udidA), b = phone('B', udidB);
  try {
    await walk(a, b);
    // A walk that skipped its own checks proves nothing.
    if (seen < 16) throw new TestError(`only ${seen} things were seen, not 16`);
    console.log(`TWO PHONES PASS: ${seen} things seen on two phones`);
  } catch (error) {
    for (const p of [a, b]) { picture(p, 'at-failure'); p.ui.saveTree(join(out, `${p.name}-screen.json`)); }
    const app = error instanceof AppFail;
    console.log(`TWO PHONES ${app ? 'FAIL' : 'NOT RUN'}: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(app ? 1 : 2);
  }
}

void main();
