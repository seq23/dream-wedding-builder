// A first opening may meet a storage call that does not answer. It must end on the plan or on an honest
// "could not read", and it must never write over a saved plan it has not read.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { boundedRead } from '../src/boundedRead';
import { loadPlan } from '../src/planLoad';
import { PLAN_START_KEY, planStartStore } from '../src/planStart';
import { restartableStart } from '../src/restartableStart';
import { FIRST_OPEN_KEY, openTimes } from '../src/firstOpenTimes';

const never = new Promise<never>(() => {});
const turn = () => new Promise(resolve => setImmediate(resolve));
const WEDDING = '2027-06-12';
const memory = (entries: [string, string][] = []) => {
  const data = new Map(entries), writes: string[] = [];
  return { data, writes, getItem: async (k: string) => data.get(k) ?? null, setItem: async (k: string, v: string) => { writes.push(k); data.set(k, v); } };
};
const reads = (storage: ReturnType<typeof memory>, over: Record<string, () => Promise<any>> = {}) => ({
  date: async (): Promise<string | null> => WEDDING,
  progress: async () => 'saved progress',
  shared: async () => null,
  details: async () => ({}),
  kept: async (): Promise<string | null> => null,
  began: (date: string, live: () => boolean) => planStartStore(storage).read(date, '2026-12-24', live),
  ...over,
});

test('a read that never answers ends in an error, and nothing is written even when it answers late', async () => {
  const storage = memory();
  let finish!: (date: string) => void;
  const late = new Promise<string>(resolve => { finish = resolve; });
  await assert.rejects(boundedRead(live => loadPlan(reads(storage, { date: () => late }), live), [5, 5]), /READ_TIMEOUT/);
  finish(WEDDING);
  await turn(); await turn();
  assert.deepEqual(storage.writes, []);
});

test('a read that fails fails the whole load: no empty plan stands in for it', async () => {
  for (const name of ['date', 'progress', 'shared', 'kept']) {
    const storage = memory();
    await assert.rejects(loadPlan(reads(storage, { [name]: async () => { throw Error(`${name} unreadable`); } }), () => true), new RegExp(`${name} unreadable`));
    assert.deepEqual(storage.writes, [], name);
  }
});

test('the plan-start day is never written over a value that could not be read', async () => {
  const written: string[] = [];
  const store = planStartStore({ getItem: async () => { throw Error('storage unavailable'); }, setItem: async k => { written.push(k); } });
  await assert.rejects(store.read(WEDDING, '2026-12-24'), /storage unavailable/);
  assert.deepEqual(written, []);
  // A damaged value was read: beginning again is right.
  const storage = memory([[PLAN_START_KEY, '{not json']]);
  assert.equal(await planStartStore(storage).read(WEDDING, '2026-12-24'), '2026-12-24');
  assert.deepEqual(storage.writes, [PLAN_START_KEY]);
  // A failed save still opens the plan.
  assert.equal(await planStartStore({ getItem: async () => null, setItem: async () => { throw Error('full'); } }).read(WEDDING, '2026-12-24'), '2026-12-24');
});

test('the Plan tab reads start together', async () => {
  const started: string[] = [];
  const hang = (name: string) => () => { started.push(name); return never; };
  void loadPlan(reads(memory(), { date: hang('date'), progress: hang('progress'), shared: hang('shared'), details: hang('details'), kept: hang('kept') }), () => true);
  await turn();
  assert.deepEqual(started, ['date', 'progress', 'shared', 'details', 'kept']);
});

test('a stuck first try costs three seconds, and the second try has long enough for a slow phone', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let calls = 0, retried = 0, answer = '';
    let finish!: (value: string) => void;
    void boundedRead(() => (++calls === 1 ? never : new Promise<string>(resolve => { finish = resolve; })), undefined, () => { retried++; }).then(value => { answer = value; });
    await turn();
    mock.timers.tick(2_999); await turn();
    assert.equal(calls, 1);
    mock.timers.tick(1); await turn();
    assert.equal(calls, 2);
    assert.equal(retried, 1);
    mock.timers.tick(35_000); await turn();
    finish('the plan'); await turn();
    assert.equal(answer, 'the plan');
  } finally { mock.timers.reset(); }
});

test('a stuck start-up is begun again, and everyone waiting gets the new answer', async () => {
  const finish: ((value: string) => void)[] = [], guards: (() => void)[] = [];
  const start = restartableStart<string>(beforeWrite => { guards.push(beforeWrite); return new Promise(resolve => finish.push(resolve)); });
  const first = start.get();
  assert.equal(start.get(), first);
  assert.equal(finish.length, 1);
  start.restart();
  assert.equal(finish.length, 2);
  // The start that was given up on may no longer write, and its answer is not handed out.
  assert.throws(() => guards[0](), /START_DROPPED/);
  finish[0]('old');
  await turn();
  finish[1]('new');
  assert.equal(await first, 'new');
  start.restart();
  assert.equal(finish.length, 2, 'an answered start is not begun again');
});

test('a start-up that has begun writing is left to finish, and a failed one is forgotten', async () => {
  let calls = 0;
  let finish!: (value: string) => void, fail!: (error: Error) => void;
  const start = restartableStart<string>(beforeWrite => { calls++; if (calls === 1) beforeWrite(); return new Promise((resolve, reject) => { finish = resolve; fail = reject; }); });
  const first = start.get();
  start.restart();
  assert.equal(calls, 1);
  fail(Error('no storage'));
  await assert.rejects(first, /no storage/);
  const second = start.get();
  assert.equal(calls, 2);
  finish('ready');
  assert.equal(await second, 'ready');
});

test('the opening note holds read names and milliseconds only, and is stored once, after a full opening', async () => {
  let clock = 0;
  const times = openTimes(() => clock);
  const storage = memory(), lines: string[] = [];
  const log = (line: string) => { lines.push(line); };
  assert.equal(await times.time('date', async () => { clock += 40; return '2027-06-12'; }), '2027-06-12');
  times.retried();
  await times.time('shared', async () => { clock += 7; return { name: 'Avery and Jordan' }; });
  await times.record(null, log);
  assert.deepEqual(storage.writes, []);
  await times.record(storage, log);
  await times.record(storage, log);
  assert.deepEqual(storage.writes, [FIRST_OPEN_KEY]);
  assert.equal(storage.data.get(FIRST_OPEN_KEY), '{"date":40,"shared.retry":7,"retries":1}');
  assert.deepEqual(lines, Array(2).fill('first-open ms {"date":40,"shared.retry":7,"retries":1}'));
});

// The screens themselves cannot run here, so their wiring is read from the source.
const source = (file: string) => readFileSync(join(import.meta.dirname, '..', file), 'utf8');

test('the launch screen, the Plan tab and Payments all read with a limit and begin a stuck start-up again', () => {
  assert.match(source('app/index.tsx'), /boundedRead\(\(\) => firstOpen\.time\('launch', \(\) => savedDate\.read\(\)\), undefined, retryStart\)/);
  assert.doesNotMatch(source('app/index.tsx'), /savedDate\.read\(\)\.then/);
  const plan = source('app/(tabs)/plan/index.tsx');
  assert.match(plan, /boundedRead\(live => loadPlan\(\{[\s\S]+?\}, live, firstOpen\.time\), undefined, retryStart\)/);
  assert.match(plan, /!ready \? \(error \? null : <Text[^>]*>Opening your plan…/);
  assert.match(source('app/(tabs)/payments/index.tsx'), /\}, undefined, retryStart\)/);
  assert.match(source('src/sharing/runtime.ts'), /beforeWrite\(\); actor = /);
});

test('every other screen with a loading line gives up too, and begins a stuck start-up again', () => {
  const traditions = source('app/(tabs)/traditions/index.tsx');
  assert.match(traditions, /boundedRead\(\(\) => Promise\.all\(\[loadTraditions[^\n]+?\]\), undefined, retryStart\)/);
  const week = source('app/(tabs)/plan/wedding-week.tsx');
  assert.match(week, /boundedRead\(\(\) => Promise\.all\(\[savedDate\.read\(\)[^\n]+?as const; \}\), undefined, retryStart\)/);
  assert.match(week, /!ready\?\(error\?null:<Text[^>]*>Opening your wedding week…/);
  const sharing = source('app/(tabs)/more/sharing.tsx');
  assert.match(sharing, /boundedRead\(async \(\) => \{[\s\S]+?\}, undefined, retryStart\)/);
  assert.match(sharing, /message === 'READ_TIMEOUT' \? 'Could not open sharing\./);
  const more = source('app/(tabs)/more/index.tsx');
  assert.match(more, /boundedRead\(\(\) => Promise\.all\(\[savedDate\.read\(\)[^\n]+?\]\), undefined, retryStart\)/);
  // Filmed 1 Jan 2027: More said "You have not chosen a wedding date yet." for seconds after one was chosen.
  assert.match(more, /setReady\(true\); \}/);
  assert.match(more, /!ready \? \(error \? null : <Text[^>]*>Opening your settings…<\/Text>\) : <Text[^>]*>\{date \?/);
  assert.equal(more.match(/You have not chosen a wedding date yet/g)?.length, 1);
  assert.match(more, /\{!ready && !error \? null : joined \?/);
  assert.equal(more.match(/\{paid \|\| \(!ready && !error\) \? null : /g)?.length, 2);
});

test('More says nothing about a date or a plan it has not read', () => {
  const more = source('app/(tabs)/more/index.tsx');
  assert.match(more, /label=\{date === null \? 'Choose my wedding date ›' : 'Change the wedding date ›'\}/);
  // Unread is not "none": the screen starts unknown, and keeps the date even when another setting fails.
  assert.match(more, /\[date, setDate\] = useState<string \| null \| undefined>\(undefined\)/);
  assert.match(more, /savedDate\.read\(\)\.then\(d => \{ if \(active\) setDate\(d\); return d; \}\)/);
  // A paid plan is not offered for sale again because a reminder setting could not be read.
  assert.match(more, /\.active\(\)\.then\(e => \{ if \(active\) setEvent\(e\); return e; \}\)/);
  // A plan that could not be read may be paid for: no price is offered. No empty "Reminders:" either.
  assert.match(more, /\? null : event === undefined \? null : <Text style=\{type\.sub\}>Add /);
  assert.match(more, /label=\{paid && reminders \? `Reminders: /);
  assert.match(more, /\[event, setEvent\] = useState<PaidEvent \| null \| undefined>\(undefined\)/);
});
