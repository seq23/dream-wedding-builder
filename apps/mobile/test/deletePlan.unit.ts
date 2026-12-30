import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deleteLocalPlan, planContentKeys, removePlanFiles } from '../src/deletePlan';
import { photoFiles } from '../src/keptPhotos';
import { dateStore } from '../src/weddingDate';
import { buildDatedPlan, lockedPlanRows, progressStore, taskCount } from '../src/planTasks';
import { addCustomTask, emptyProgress, toggleDone } from '../../../lib/plan-progress';

test('delete clears content and reminders, preserves purchases, and refuses silent cancellation failure', async () => {
  const data = new Map(planContentKeys.map(key => [key, 'old content']));
  // Seed these independently so an omitted deletion key fails this regression.
  const privateKeys = ['dw.planning-details.v1', 'dw.ai-signups.v1', 'dw.ai-marketing.v1'];
  for (const key of privateKeys) data.set(key, 'private details');
  data.set('dw.billing.active-event.v1', '');
  data.set('dw.billing.events.v1', 'paid event history');
  data.set('unrelated', 'keep');
  const storage = {
    async getItem(key: string) { return data.get(key) ?? null; },
    async setItem(key: string, value: string) { data.set(key, value); },
    async removeMany(keys: string[]) { keys.forEach(key => data.delete(key)); },
  };
  await dateStore(storage).save('2028-06-12', '2026-11-11');
  const progress = progressStore(storage);
  const pendingSave = progress.update(() => toggleDone(addCustomTask(emptyProgress(), '9-months', 'Our own task', 'own-1'), 'own::own-1', '2026-11-11T09:00:00Z'));
  await pendingSave;
  assert.equal(taskCount(await progress.read()).done, 1);
  assert.equal((await progress.read()).custom.length, 1);
  let scheduled = ['dw-wedding-day'];
  await assert.rejects(deleteLocalPlan(storage, async () => { throw Error('OS failure'); }, async () => {}));
  assert.equal(data.get('dw.wedding-date.v1'), '2028-06-12');
  await deleteLocalPlan(storage, async () => { scheduled = []; }, () => progress.update(() => emptyProgress()));
  assert.deepEqual(scheduled, []);
  for (const key of [...planContentKeys, ...privateKeys]) assert.equal(data.has(key), false);
  assert.equal(await dateStore(storage).read(), null);
  assert.equal(taskCount(await progressStore(storage).read()).done, 0);
  assert.equal((await progressStore(storage).read()).custom.length, 0);
  assert.equal(data.get('dw.billing.events.v1'), 'paid event history');
  assert.equal(data.get('unrelated'), 'keep');
});


test('date edits from settings are read afresh by the plan without losing tasks or ticks', async () => {
  const data = new Map<string, string>();
  const storage = {
    async getItem(key: string) { return data.get(key) ?? null; },
    async setItem(key: string, value: string) { data.set(key, value); },
  };
  const dates = dateStore(storage);
  const progress = progressStore(storage);
  const saved = await progress.update(() => toggleDone(
    addCustomTask(emptyProgress(), '9-months', 'Our own task', 'own-1'),
    'own::own-1', '2026-11-11T09:00:00Z',
  ));
  // Same reads and shared date projection used when the plan regains focus.
  async function openPlan() {
    const [date, tasks] = await Promise.all([dates.read(), progress.read()]);
    return { plan: buildDatedPlan(date ?? '', '2026-11-11'), locked: lockedPlanRows(date ?? '', '9-months', '2026-11-11'), tasks };
  }
  await dates.save('2028-06-12', '2026-11-11');
  const before = await openPlan();
  await dates.save('2028-07-12', '2026-11-11');
  const after = await openPlan();
  assert.notDeepEqual(after.plan.windows, before.plan.windows);
  assert.ok(before.locked.length > 0);
  assert.notEqual(after.locked[0].dueOn, before.locked[0].dueOn);
  assert.deepEqual(after.tasks, saved);
  await dates.save('', '2026-11-11');
  const undated = await openPlan();
  assert.equal(undated.plan.state, 'none');
  assert.deepEqual(undated.locked, []);
  assert.deepEqual(undated.tasks, saved);
});

// Promise audit, 27 Nov 2026: the privacy page says "Delete my plan from this phone" removes what
// the app kept, but the saved journey (typed wish, town, guests, budget, AI answer) survived it.
// Every storage key the app's code names must be deleted or be kept on purpose, so a new key
// cannot slip past the delete again.
test('delete removes the saved journey and after-wedding picks', async () => {
  const data = new Map<string, string>([['dw.journey.v1', '{"wish":"a garden party","town":"Memphis"}'], ['dw.after-wedding.kept.v1', '["thank-yous"]']]);
  const storage = { async removeMany(keys: string[]) { keys.forEach(key => data.delete(key)); } };
  await deleteLocalPlan(storage, async () => {}, async () => {});
  assert.equal(data.has('dw.journey.v1'), false);
  assert.equal(data.has('dw.after-wedding.kept.v1'), false);
});

test('every storage key in the app is either deleted by Delete my plan or kept on purpose', async () => {
  const { readdirSync, readFileSync, statSync } = await import('node:fs');
  const { join } = await import('node:path');
  const root = join(import.meta.dirname, '..');
  const files: string[] = [];
  const walk = (dir: string) => { for (const name of readdirSync(dir)) { const p = join(dir, name); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(name)) files.push(p); } };
  walk(join(root, 'src')); walk(join(root, 'app'));
  const named = new Set<string>();
  for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/['"`](dw\.[a-z0-9.-]+\.v\d+|dw-plan-progress)['"`]/g)) named.add(m[1]);
  assert.ok(named.size >= 20, `expected the app's storage keys, found ${named.size}`);
  const { keptKeys } = await import('../src/deletePlan');
  const missed = [...named].filter(key => !planContentKeys.includes(key) && !keptKeys.includes(key));
  assert.deepEqual(missed, []);
});

// A phone's files, as far as the photo copies use them.
function fakeFiles() {
  const files = new Set<string>(); let folder = false;
  class Directory { uri = 'file:///docs/dw-journey-photos'; get exists() { return folder; } create() { folder = true; } delete() { folder = false; files.clear(); } }
  class File {
    uri: string;
    constructor(from: string | Directory, name?: string) { this.uri = typeof from === 'string' ? from : `${from.uri}/${name}`; }
    get exists() { return files.has(this.uri); }
    async copy(to: File) { if (!folder) throw new Error('no folder'); files.add(to.uri); }
    delete() { files.delete(this.uri); }
  }
  return { files, photos: photoFiles((async () => ({ File, directory: new Directory() })) as never) };
}

test('photo copies are kept in the app folder, found by name, and removed one at a time or all at once', async () => {
  const { files, photos } = fakeFiles();
  assert.equal(await photos.uri('1.jpg'), null);
  const kept = await photos.keep('file:///tmp/picked.jpg', '1.jpg');
  assert.equal(kept, 'file:///docs/dw-journey-photos/1.jpg');
  await photos.keep('file:///tmp/picked2.jpg', '2.jpg');
  assert.equal(await photos.uri('1.jpg'), kept);
  await photos.remove('1.jpg');
  assert.deepEqual([...files], ['file:///docs/dw-journey-photos/2.jpg']);
  await photos.clear();
  assert.equal(files.size, 0);
});

test('deleting the plan removes purchased files and photo copies; the web preview has neither', async () => {
  const cleared: string[] = [];
  const archives = { clear: async () => { cleared.push('archives'); } };
  const photos = { clear: async () => { cleared.push('photos'); } };
  await removePlanFiles('web', archives, photos);
  assert.deepEqual(cleared, []);
  await removePlanFiles('android', archives, photos);
  assert.deepEqual(cleared, ['archives', 'photos']);
});

test('"Delete my plan" on the phone hands both file stores to the delete', () => {
  assert.match(readFileSync('app/(tabs)/more/index.tsx', 'utf8'), /removePlanFiles\(Platform\.OS, phoneArchives, phonePhotos\)/);
});

test('a share that cannot be ended stops the delete until the person says delete anyway', async () => {
  let removed = 0;
  const gone: string[] = [];
  const storage = { async getItem() { return null; }, async setItem() {}, async removeMany(keys: string[]) { removed++; gone.push(...keys); } };
  const stuck = async () => { throw Error('No connection'); };
  assert.equal(await deleteLocalPlan(storage, async () => {}, async () => {}, async () => {}, stuck), false);
  assert.equal(removed, 0);
  assert.equal(await deleteLocalPlan(storage, async () => {}, async () => {}, async () => {}, stuck, true), true);
  assert.equal(removed, 1);
  // Deleting anyway still keeps the unconfirmed Stop, or the shared copy would stay online.
  assert.ok(gone.includes('dw.sharing.session.v1') && !gone.includes('dw.sharing.pending-stop.v1'));
  const screen = readFileSync('app/(tabs)/more/index.tsx', 'utf8');
  assert.match(screen, /if \(deleted\) router\.replace\('\/'\);\s*else \{[^}]*setStillShared\(true\);/);
  // A damaged stop queue can never be re-sent, so the warning must not promise a retry or a later removal.
  assert.match(screen, /setUnreadable\(await phoneSharing\(\)\.then\(api => api\.stopUnreadable\(\)\)/);
  assert.match(screen, /unreadable \? `\$\{UNREADABLE_STOP_NOTE\} Nothing has been deleted/);
  assert.match(screen, /Nothing has been deleted[\s\S]*void remove\(true\)/);
});
