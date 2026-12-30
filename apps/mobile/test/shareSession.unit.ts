import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { sharingProblem, SharingNotice } from '../src/sharing/notice';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { taskKey, toggleDone } from '../../../lib/plan-progress';
import { shareClient, ShareRefused } from '../src/sharing/client';
import { inviteLink, newShareKey, SHARE_UNAVAILABLE } from '../src/sharing/crypto';
import { sharedPlan, sharedProgress, sharingSession, endedNoteShown, endedUnseen,endingSoon, ENDING_WARNING_MS, INVITE_MS, OWNER_SHARE_ENDED, PENDING_JOIN_KEY, PENDING_STOP_KEY, UNREADABLE_STOPS_KEY, SHARE_SESSION_KEY, type SharedPlan, type ShareSession } from '../src/sharing/session';
import { keepInPersonalPlan } from '../src/sharing/keep';
import { activeSharing } from '../src/sharing/active';
import { noticeWords, phonesState, phonesWords, statusLine } from '../src/sharing/words';
import { progressStore } from '../src/planTasks';
import { SHARE_INVITE_MS } from '../../../lib/plan-share';
import { anon, purchase, shareServer } from './shareServer';
import { deleteLocalPlan } from '../src/deletePlan';

const rng = (size: number) => new Uint8Array(randomBytes(size));
const list = { windows: [{ id: 'wedding-week', label: 'Example week' }], tasks: [
  { id: 'chairs', window: 'wedding-week', text: 'Fictional robots arrange violet chairs', daysBefore: 2, owner: '', kind: 'task' as const },
  { id: 'payment', window: 'wedding-week', text: 'Fictional robots pay for marmalade', daysBefore: 1, owner: '', kind: 'payment' as const },
] };
const fixture = (): SharedPlan => ({ event: { id: 'event-1', name: 'Fictional robot wedding', date: '2028-06-12' }, list, ticks: {}, joined: false });
const keys = list.tasks.map(task => taskKey(task.window, task.text));
function phone() {
  const data = new Map<string, string>([['dw.billing.events.v1', 'personal purchase history'], ['dw-plan-progress', 'personal ticks'], ['dw.wedding-date.v1', '2030-06-12']]);
  const storage = {
    async getItem(key: string) { return data.get(key) ?? null; },
    async setItem(key: string, value: string) { data.set(key, value); },
    async removeMany(keys: string[]) { keys.forEach(key => data.delete(key)); },
  };
  return { data, storage };
}
function server() {
  const real = shareServer();
  return { ...real, client: shareClient(rng, real.transport) };
}
/** What the inviting phone proves: the delivered list and the buyer id that paid for it. */
const paid = (plan: SharedPlan = fixture(), n = 1) => async () => ({ plan, buyer: anon(n) });
const refused = (code: string) => (error: unknown) => error instanceof ShareRefused && error.code === code;

test('invite requires verified owner content; inspection changes nothing; joined access uses the entire delivered list without purchases', async () => {
  const s = server(), owner = phone(), partner = phone();
  let verified = false, checks = 0;
  const a = sharingSession(owner.storage, s.client, 'a'.repeat(32), async () => { checks++; return verified ? { plan: fixture(), buyer: anon(1) } : null; });
  await assert.rejects(a.invite(), /full plan is needed/);
  assert.equal(s.calls.length, 0);
  verified = true;
  const invite = inviteLink((await a.invite()).link);
  const b = sharingSession(partner.storage, s.client, 'b'.repeat(32), async () => { assert.fail('Joined phone never asks for a purchase'); });
  const before = [...partner.data];
  const asked = s.calls.length;
  await b.inspect(invite);
  await assert.rejects(b.inspect('https://example.org/two-phones'), { message: SHARE_UNAVAILABLE });
  assert.equal(s.calls.length, asked);
  assert.deepEqual([...partner.data], before);
  assert.equal((await a.sync())?.partner, 'waiting');
  const joined = await b.join(invite);
  assert.equal(joined?.role, 'joined');
  assert.deepEqual(joined?.plan.list, list);
  assert.equal(joined?.plan.list.tasks.length, list.tasks.length);
  const seen = await a.sync();
  assert.equal(seen?.plan.joined, true);
  assert.equal(seen?.partner, 'joined');
  assert.equal(checks, 2);
  for (const [key, value] of before) assert.equal(partner.data.get(key), value);
  assert.equal(partner.data.size, before.length + 2);
  assert.equal(partner.data.get(PENDING_JOIN_KEY), 'null');
  assert.ok(!s.calls.some(call => call.includes('#')));
  assert.equal(s.rows().length, 1);
  for (const document of s.rows()) assert.ok(!document.ciphertext.includes(list.tasks[0].text));
});

test('offline ticks survive restart, merge both phones and payment completion, and preserve later unticks', async () => {
  const s = server(), owner = phone(), partner = phone();
  let time = 10;
  const a = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid(), () => time);
  const invite = inviteLink((await a.invite()).link);
  let b = sharingSession(partner.storage, s.client, 'b'.repeat(32), async () => null, () => time);
  await b.join(invite);
  s.offline(true);
  await a.tick(keys[0], true);
  await b.tick(keys[1], true);
  await assert.rejects(b.sync(), /No connection/);
  b = sharingSession(partner.storage, s.client, 'b'.repeat(32), async () => null, () => time);
  assert.equal((await b.read())?.plan.ticks[keys[1]].done, true);
  s.offline(false);
  await Promise.all([a.sync(), b.sync()]);
  await Promise.all([a.sync(), b.sync()]);
  for (const session of [await a.read(), await b.read()]) {
    assert.equal(session?.plan.ticks[keys[0]].done, true);
    assert.equal(session?.plan.ticks[keys[1]].done, true);
  }
  time = 9; // Clock rollback cannot resurrect the old tick.
  await b.tick(keys[0], false);
  await b.sync(); await a.sync();
  assert.equal((await a.read())?.plan.ticks[keys[0]].done, false);
  assert.equal((await a.read())?.plan.ticks[keys[0]].at, 11);
});

test('temporary outages keep access; stopping removes joined access after sync and preserves both personal plans', async () => {
  const s = server(), owner = phone(), partner = phone();
  const ownBefore = [...owner.data], partnerBefore = [...partner.data];
  const a = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid());
  const b = sharingSession(partner.storage, s.client, 'b'.repeat(32), async () => null);
  await b.join(inviteLink((await a.invite()).link));
  s.outage(true);
  // A server that is down says nothing about the plan: busy, never "unavailable" or "ended".
  await assert.rejects(b.sync(), { message: 'Sharing is busy. Your changes are safe on this phone.' });
  assert.ok((await b.read())?.plan.list);
  // The server is down: Stop still works on this phone, and says it is not confirmed yet.
  assert.equal(await a.stop(), false);
  assert.equal(await a.read(), null);
  assert.equal(await a.stopPending(), true);
  assert.equal(await a.flushStops(), false);
  assert.equal(s.rows().length, 1);
  s.outage(false);
  assert.equal(await a.flushStops(), true);
  assert.equal(await a.stopPending(), false);
  assert.equal(s.rows().length, 0);
  assert.equal(await b.sync(), null);
  assert.equal(await b.read(), null);
  assert.equal(partner.data.get(SHARE_SESSION_KEY), 'null');
  for (const [key, value] of ownBefore) assert.equal(owner.data.get(key), value);
  for (const [key, value] of partnerBefore) assert.equal(partner.data.get(key), value);
});

test('leave affects only the joined phone, and wrong-key/unknown joins neither overwrite nor grant access', async () => {
  const s = server(), owner = phone(), partner = phone();
  const a = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid());
  const link = (await a.invite()).link;
  const b = sharingSession(partner.storage, s.client, 'b'.repeat(32), async () => null);
  const before = [...partner.data];
  for (const bad of [{ ...link, key: newShareKey(rng) }, { ...link, id: 'f'.repeat(64) }]) {
    await assert.rejects(b.join(inviteLink(bad)), { message: SHARE_UNAVAILABLE });
    for (const [key, value] of before) assert.equal(partner.data.get(key), value);
    assert.equal(partner.data.has(SHARE_SESSION_KEY), false);
    assert.equal(await b.read(), null);
  }
  await b.join(inviteLink(link));
  await assert.rejects(b.stop(), /Only the inviting phone/);
  await assert.rejects(a.leave(), /Stop sharing/);
  await assert.rejects(b.invite(), /Leave or stop/);
  await b.leave();
  assert.equal(await b.read(), null);
  assert.equal((await a.sync())?.partner, 'left');
  assert.equal(s.rows().length, 1);
});

test('invalid snapshots, conflict exhaustion and storage failures stay visible without discarding pending ticks', async () => {
  for (const bad of [null, {}, { ...fixture(), event: { ...fixture().event, date: '2028-02-30' } }, { ...fixture(), list: { ...list, tasks: [list.tasks[0], list.tasks[0]] } }]) assert.throws(() => sharedPlan(bad));
  // A tick for a task this list does not have (a newer app, a changed list) is carried, not refused, and never shown.
  const unlisted = sharedPlan({ ...fixture(), ticks: { unknown: { at: 1, actor: 'a'.repeat(32), done: true } } }, true);
  assert.deepEqual(unlisted.ticks.unknown, { at: 1, actor: 'a'.repeat(32), done: true });
  assert.deepEqual(sharedProgress(unlisted).done, {});
  const extra = sharedPlan({ ...fixture(), payments: [{ amount: 100 }], userId: 'private', event: { ...fixture().event, receipt: 'private' } });
  assert.deepEqual(extra, sharedPlan(fixture()));
  const s = server(), owner = phone();
  const a = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid());
  await a.invite();
  await a.tick(keys[0], true);
  const before = owner.data.get(SHARE_SESSION_KEY);
  await assert.rejects(a.tick('unknown', true));
  assert.equal(owner.data.get(SHARE_SESSION_KEY), before);
  s.conflict(true);
  const count = s.calls.length;
  await assert.rejects(a.sync(), /Try syncing again/);
  assert.equal(s.calls.length - count, 6); // Three bounded read/write attempts.
  assert.equal(owner.data.get(SHARE_SESSION_KEY), before);
  s.conflict(false);
  await a.sync();
  const fail = sharingSession({ ...owner.storage, async setItem() { throw Error('disk full'); } }, s.client, 'a'.repeat(32), async () => null);
  await assert.rejects(fail.tick(keys[0], false), /disk full/);
  assert.equal((await a.read())?.plan.ticks[keys[0]].done, true);
  owner.data.set(SHARE_SESSION_KEY, '{broken');
  await assert.rejects(a.read(), { message: SHARE_UNAVAILABLE });
});

test('deleting local plan removes the shared-access cache and key while retaining purchase history', async () => {
  const s = server(), owner = phone();
  await sharingSession(owner.storage, s.client, 'a'.repeat(32), paid()).invite();
  owner.data.set(PENDING_JOIN_KEY, JSON.stringify({ id: 'a'.repeat(64), secret: 'b'.repeat(64) }));
  await deleteLocalPlan(owner.storage, async () => {}, async () => {});
  assert.equal(owner.data.has(SHARE_SESSION_KEY), false);
  assert.equal(owner.data.has(PENDING_JOIN_KEY), false);
  assert.equal(owner.data.get('dw.billing.events.v1'), 'personal purchase history');
});

test('shared own-task additions, edits, removals and ticks merge offline without resurrecting deleted tasks', async () => {
  const s = server(), owner = phone(), partner = phone();
  let at = 100;
  const a = sharingSession(owner.storage,s.client,'a'.repeat(32),paid(),()=>at);
  const b = sharingSession(partner.storage,s.client,'b'.repeat(32),async()=>null,()=>at);
  await b.join(inviteLink((await a.invite()).link));
  s.offline(true);
  await a.updateProgress(p=>({...p,custom:[...p.custom,{id:'a',windowId:'wedding-week',text:'Fictional violet robots rehearse'}]}));
  await b.updateProgress(p=>({...p,custom:[...p.custom,{id:'b',windowId:'wedding-week',text:'Fictional orange robots rehearse'}]}));
  s.offline(false);
  await a.sync(); await b.sync(); await a.sync();
  assert.equal((await a.read())?.plan.custom?.a.value?.text,'Fictional violet robots rehearse');
  assert.equal((await b.read())?.plan.custom?.b.value?.text,'Fictional orange robots rehearse');
  at++;
  await b.updateProgress(p=>({...p,custom:p.custom.map(t=>t.id==='a'?{...t,text:'Fictional violet robots dance'}:t),done:{...p.done,'own::a':new Date(at).toISOString()}}));
  await b.sync(); await a.sync();
  assert.equal((await a.read())?.plan.custom?.a.value?.text,'Fictional violet robots dance');
  assert.equal((await a.read())?.plan.ticks['own::a'].done,true);
  at++;
  await a.updateProgress(p=>({...p,custom:p.custom.filter(t=>t.id!=='a')}));
  await a.sync(); await b.sync(); await a.sync();
  assert.equal((await b.read())?.plan.custom?.a.value,null);
  assert.equal((await a.read())?.plan.custom?.a.value,null);
});

test('active shared access drives full list, payments, packet and week, then restores the personal plan after revocation', async () => {
  const { activeSharing, OWNER_PLAN_KEY } = await import('../src/sharing/active');
  const { sharedProgress } = await import('../src/sharing/session');
  const { paymentRows } = await import('../src/payments');
  const { packetModel } = await import('../src/packet');
  const { weekTasks } = await import('../src/weddingWeek');
  const { reminderSchedule } = await import('../src/reminders');
  const s=server(), owner=phone(), partner=phone();
  const a=sharingSession(owner.storage,s.client,'a'.repeat(32),paid());
  const b=sharingSession(partner.storage,s.client,'b'.repeat(32),async()=>null);
  const ownerAccess=activeSharing(owner.storage,a,async()=>({id:'event-1'}));
  const joinedAccess=activeSharing(partner.storage,b,async()=>null);
  await b.join(inviteLink((await a.invite()).link));
  await b.tick(keys[1],true);
  const plan=(await joinedAccess.plan())!;
  const progress=await joinedAccess.progress(async()=>assert.fail('must use shared overlay'));
  assert.equal(Object.keys(progress.done).length,1);
  assert.equal(paymentRows(plan.list,plan.event.date,[],{},true).length,1);
  assert.equal(weekTasks(plan.list,plan.event.date,progress,true).length,list.tasks.length);
  const model=packetModel({shared:true,names:plan.event.name,date:plan.event.date,progress,unlocked:true,list:plan.list,payments:{own:[],edits:{}},week:{who:{},contacts:[]}});
  assert.equal(model.total,list.tasks.length);
  assert.equal(model.payments[0].paidOn,progress.done[keys[1]].slice(0,10));
  assert.ok(reminderSchedule(plan.event.date,progress,new Date(2027,0,1),true,undefined,plan.list).some(r=>r.body.includes(list.tasks[0].text)));
  await b.sync(); await a.sync();
  await ownerAccess.stop();
  assert.ok(owner.data.has(OWNER_PLAN_KEY));
  assert.equal((await ownerAccess.plan())?.list.tasks.length,list.tasks.length);
  assert.ok(sharedProgress((await ownerAccess.plan())!).done[keys[1]]);
  await b.sync();
  assert.equal(await joinedAccess.plan(),null);
  const personal={done:{personal:'2020-01-01'},custom:[]};
  assert.deepEqual(await joinedAccess.progress(async()=>personal),personal);
  assert.equal(partner.data.get('dw.billing.events.v1'),'personal purchase history');
  assert.equal(partner.data.get('dw-plan-progress'),'personal ticks');
});

test("only the owner updates event metadata and only the shared event's unlock record is backed up without granting the partner a purchase", async()=>{
  const s=server(), owner=phone(), partner=phone();
  const history={firstEventId:'event-1',extras:[],events:[{...fixture().event,fullPlan:true,dateChanges:0},{id:'event-2',name:'Fictional second robot event',date:'2029-06-12',fullPlan:true,dateChanges:1}]};
  const a=sharingSession(owner.storage,s.client,'a'.repeat(32),paid({...fixture(),history}));
  const b=sharingSession(partner.storage,s.client,'b'.repeat(32),async()=>null);
  await b.join(inviteLink((await a.invite()).link));
  await assert.rejects(b.updateOwnerEvent({...fixture().event,date:'2028-06-13'}));
  await a.updateOwnerEvent({...fixture().event,date:'2028-06-13'}); await a.sync(); await b.sync();
  assert.equal((await b.read())?.plan.event.date,'2028-06-13');
  assert.deepEqual((await b.read())?.plan.history?.events.map(e=>e.id),['event-1']); // her other events never reach the partner
  assert.equal(partner.data.get('dw.billing.events.v1'),'personal purchase history');
});

test('shared full-pack provenance survives joining, removal and undo',async()=>{
  const {addTraditionPack,removeTraditionPack,restoreTraditionTasks}=await import('../src/traditionPacks');
  const {sharedProgress}=await import('../src/sharing/session');
  const pack={id:'catholic',tasks:[{id:'robots',windowId:'wedding-week',text:'Fictional robots carry violet umbrellas',source:'https://example.com/fictional'}]};
  const s=server(),owner=phone(),partner=phone();
  const a=sharingSession(owner.storage,s.client,'a'.repeat(32),paid({...fixture(),packs:[pack]}));
  const b=sharingSession(partner.storage,s.client,'b'.repeat(32),async()=>null);
  await b.join(inviteLink((await a.invite()).link));
  await b.updateProgress(p=>addTraditionPack(p,pack,true));await b.sync();await a.sync();
  const before=sharedProgress((await a.read())!.plan);
  assert.equal(before.custom.length,1);
  await a.updateProgress(p=>removeTraditionPack(p,'catholic'));await a.sync();await b.sync();
  assert.equal(sharedProgress((await b.read())!.plan).custom.length,0);
  await b.updateProgress(p=>restoreTraditionTasks(p,before.custom));await b.sync();await a.sync();
  assert.deepEqual(sharedProgress((await a.read())!.plan).custom,before.custom);
});

test('stopping drains pending writes before preserving the owner; local deletion never clears remote ticks',async()=>{
  const {activeSharing}=await import('../src/sharing/active');
  const s=server(),owner=phone(),partner=phone();
  const a=sharingSession(owner.storage,s.client,'a'.repeat(32),paid());
  const b=sharingSession(partner.storage,s.client,'b'.repeat(32),async()=>null);
  await b.join(inviteLink((await a.invite()).link));
  const pending=a.tick(keys[0],true);
  const access=activeSharing(owner.storage,a,async()=>({id:'event-1',date:'2028-06-13'}));
  await access.stop();await pending;
  assert.equal((await access.plan())?.ticks[keys[0]].done,true);
  assert.equal((await access.plan())?.event.date,'2028-06-13');
  // A second independent share proves deleting one phone does not publish an empty plan.
  const fresh=sharingSession(phone().storage,s.client,'c'.repeat(32),paid(fixture(),2));
  await fresh.invite();await fresh.tick(keys[0],true);await fresh.sync();
  const snapshot=JSON.stringify(s.rows());
  await a.drain();
  await deleteLocalPlan(owner.storage,async()=>{},a.drain);
  assert.equal(JSON.stringify(s.rows()),snapshot);
});

test('deleting the plan on the inviting phone stops sharing first; if that cannot be confirmed it deletes nothing until told to', async () => {
  const s = server(), owner = phone(), partner = phone();
  const a = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid());
  const b = sharingSession(partner.storage, s.client, 'b'.repeat(32), async () => null);
  await b.join(inviteLink((await a.invite()).link));
  assert.equal(s.rows().length, 1);
  assert.equal(await deleteLocalPlan(owner.storage, async () => {}, a.drain, async () => {}, () => a.stop()), true);
  assert.equal(s.rows().length, 0);
  assert.equal(await b.sync(), null);
  assert.equal(await b.read(), null);
  const offlineOwner = phone();
  const c = sharingSession(offlineOwner.storage, s.client, 'c'.repeat(32), paid());
  await c.invite();
  s.offline(true);
  const before = offlineOwner.data.get('dw-plan-progress');
  assert.equal(await deleteLocalPlan(offlineOwner.storage, async () => {}, c.drain, async () => {}, () => c.stop()), false);
  assert.equal(offlineOwner.data.get('dw-plan-progress'), before);
  assert.equal(await deleteLocalPlan(offlineOwner.storage, async () => {}, c.drain, async () => {}, () => c.flushStops(), true), true);
  assert.equal(offlineOwner.data.has('dw-plan-progress'), false);
  assert.equal(s.rows().length, 1);
  // The phone still remembers the Stop after the delete and after a restart.
  s.offline(false);
  const restarted = sharingSession(offlineOwner.storage, s.client, 'c'.repeat(32), paid());
  assert.equal(await restarted.flushStops(), true);
  assert.equal(s.rows().length, 0);
});

test('a plan the size of the real full list, with every pack added and every task ticked, still shares and syncs', async () => {
  // Fictional text at the real shape: 100 tasks of 92 characters, 7 packs of 14 tasks.
  const windowId = '9-months', actor = 'a'.repeat(32);
  const big = { windows: [{ id: windowId, label: 'Example window' }], tasks: Array.from({ length: 100 }, (_, i) => ({
    id: `task-${i}`, window: windowId, text: `Fictional task ${String(i).padStart(3, '0')} ${'x'.repeat(73)}`, daysBefore: i, owner: 'Fictional owner', kind: 'task' as const })) };
  const packIds = ['catholic', 'jewish', 'hindu', 'muslim-nikah', 'nigerian', 'mexican', 'chinese-tea'];
  const packs = packIds.map(id => ({ id, tasks: Array.from({ length: 14 }, (_, i) => ({ id: `t${i}`, windowId, text: `Fictional pack task ${i} ${'y'.repeat(100)}`, source: `https://example.org/${'s'.repeat(60)}/${i}` })) }));
  const custom = Object.fromEntries(packs.flatMap(p => p.tasks.map(t => { const id = `tradition:${p.id}:${t.id}`; return [id, { at: 1, actor, value: { id, text: t.text, windowId, tradition: { packId: p.id, taskId: t.id, text: t.text, windowId, source: t.source } } }]; })));
  const ticks = Object.fromEntries([...big.tasks.map(t => taskKey(t.window, t.text)), ...Object.keys(custom).map(id => `own::${id}`)].map(key => [key, { at: 1800000000000, actor, done: true }]));
  const plan = sharedPlan({ event: { id: 'event-1', name: 'Fictional robot wedding', date: '2028-06-12' }, list: big, packs, custom, ticks, joined: false });
  assert.ok(JSON.stringify(plan).length > 64 * 1024, 'fixture must be larger than the old cap');
  const s = server(), owner = phone(), partner = phone();
  const a = sharingSession(owner.storage, s.client, actor, paid(plan));
  const b = sharingSession(partner.storage, s.client, 'b'.repeat(32), async () => null);
  await b.join(inviteLink((await a.invite()).link));
  await b.tick(taskKey(windowId, big.tasks[0].text), false);
  await b.sync();
  assert.equal((await a.sync())?.plan.ticks[taskKey(windowId, big.tasks[0].text)].done, false);
});

test('the link lets one phone in; a dropped read after Join retries with the same place', async () => {
  const s = server(), owner = phone(), partner = phone(), third = phone();
  const a = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid());
  const invite = inviteLink((await a.invite()).link);
  const b = sharingSession(partner.storage, s.client, 'b'.repeat(32), async () => null);
  s.failNextRead();
  await assert.rejects(b.join(invite), /No connection/);
  assert.equal(await b.read(), null);
  assert.match(JSON.parse(partner.data.get(PENDING_JOIN_KEY)!).secret, /^[a-f0-9]{64}$/);
  assert.equal((await b.join(invite))?.role, 'joined');
  assert.equal(s.calls.filter(call => call.startsWith('POST') && call.includes('?id=')).length, 1);
  const c = sharingSession(third.storage, s.client, 'c'.repeat(32), async () => null);
  await assert.rejects(c.join(invite), refused('link_used'));
  assert.equal(await c.read(), null);
});

test('a link older than seven days is refused, and the phone and server agree on seven', async () => {
  assert.equal(INVITE_MS, SHARE_INVITE_MS);
  const s = server(), owner = phone(), partner = phone();
  const a = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid());
  const invite = inviteLink((await a.invite()).link);
  s.later(INVITE_MS + 1000);
  const b = sharingSession(partner.storage, s.client, 'b'.repeat(32), async () => null);
  await assert.rejects(b.join(invite), refused('invite_expired'));
  assert.equal(await b.read(), null);
});

test('one share a purchase: a phone that lost its secret replaces it, and a new link drops the joined phone', async () => {
  const s = server(), owner = phone(), partner = phone(), again = phone(), third = phone();
  const a = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid());
  const first = inviteLink((await a.invite()).link);
  const lost = sharingSession(again.storage, s.client, 'd'.repeat(32), paid());
  await assert.rejects(lost.invite(), refused('already_shared'));
  assert.equal(await lost.read(), null);
  await lost.invite({ replace: true });
  assert.equal(s.rows().length, 1);
  await assert.rejects(a.sync(), { message: OWNER_SHARE_ENDED });
  assert.ok(await a.read());
  const b = sharingSession(partner.storage, s.client, 'b'.repeat(32), async () => null);
  await assert.rejects(b.join(first), { message: SHARE_UNAVAILABLE });

  const second = (await lost.read())!.link;
  await b.join(inviteLink(second));
  await assert.rejects(b.newLink(), /Only the inviting phone/);
  const fresh = (await lost.newLink()).link;
  assert.notEqual(fresh.id, second.id);
  assert.equal(await b.sync(), null);
  assert.equal(await b.read(), null);
  const c = sharingSession(third.storage, s.client, 'c'.repeat(32), async () => null);
  assert.equal((await c.join(inviteLink(fresh)))?.role, 'joined');
});

test('the daily check keeps the share while paid, waits a day after an unsure answer, and a refund keeps her ticks', async () => {
  const s = server(), owner = phone(), partner = phone();
  owner.data.delete('dw-plan-progress');
  let time = 1_800_000_000_000;
  const a = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid(), () => time);
  const invite = inviteLink((await a.invite()).link);
  const b = sharingSession(partner.storage, s.client, 'b'.repeat(32), async () => null);
  await b.join(invite);
  await a.tick(keys[0], true);
  const buyer = async () => anon(1);
  const keep = (plan: SharedPlan) => keepInPersonalPlan(owner.storage, plan);
  const checks = () => s.calls.filter(call => call.startsWith('PATCH')).length;
  await b.renew(buyer, keep);
  assert.equal(checks(), 0); // only the inviting phone asks
  await a.renew(buyer, keep);
  assert.equal(checks(), 0); // making the link proved the purchase today
  time += 86_400_000;

  s.rc.fail = () => Response.json({}, { status: 500 });
  await a.renew(buyer, keep);
  await a.renew(buyer, keep);
  assert.equal(checks(), 1);
  assert.ok(await a.read());
  time += 86_400_000;
  s.rc.fail = undefined;
  await a.renew(buyer, keep);
  assert.equal(checks(), 2);
  assert.ok(await a.read());
  assert.equal(s.rows().length, 1);

  s.rc.buyers.set(anon(1), [purchase(1, { status: 'refunded' })]);
  time += 86_400_000;
  await assert.rejects(a.renew(buyer, keep), refused('refunded'));
  assert.equal(await a.read(), null);
  assert.equal(s.rows().length, 0);
  assert.ok((await progressStore(owner.storage).read()).done[keys[0]]);
  assert.equal(await b.sync(), null);
});

test('leaving works with no connection', async () => {
  const s = server(), owner = phone(), partner = phone();
  const a = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid());
  const b = sharingSession(partner.storage, s.client, 'b'.repeat(32), async () => null);
  await b.join(inviteLink((await a.invite()).link));
  s.offline(true);
  await b.leave();
  assert.equal(await b.read(), null);
});

test('a phone that cannot keep the new link takes the server copy back down', async () => {
  const s = server(), owner = phone();
  let full = true;
  const storage = { ...owner.storage, async setItem(key: string, value: string) { if (full) throw Error('storage full'); await owner.storage.setItem(key, value); } };
  const inviting = sharingSession(storage, s.client, 'a'.repeat(32), paid());
  await assert.rejects(inviting.invite(), /storage full/);
  assert.equal(s.rows().length, 0);
  full = false;
  await inviting.invite();
  assert.equal(s.rows().length, 1);
});

async function pair(now: () => number = Date.now) {
  const s = server(), owner = phone(), partner = phone();
  const a = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid(), now);
  const b = sharingSession(partner.storage, s.client, 'b'.repeat(32), async () => null, now);
  await b.join(inviteLink((await a.invite()).link));
  await a.sync(); await b.sync();
  return { s, a, b, owner, partner };
}
const writes = (calls: string[]) => calls.filter(call => call.startsWith('PUT ')).length;

test('a quiet sync asks only for something newer, downloads nothing and writes nothing', async () => {
  const { s, a } = await pair();
  const held = (await a.read())!, from = s.calls.length;
  const answers: number[] = [];
  const client = shareClient(rng, async (input, init) => { const response = await s.transport(input, init); answers.push(response.status); return response; });
  const same = await client.read(held.link, held.secret, held.revision);
  assert.deepEqual([answers, same.plaintext, same.revision, same.partner], [[204], null, held.revision, 'joined']);
  assert.ok(same.expiresAt! > Date.now());
  const after = await a.sync();
  assert.ok(s.calls.slice(from).every(call => call.startsWith('GET ') && call.endsWith(`&revision=${held.revision}`)));
  assert.equal(writes(s.calls.slice(from)), 0);
  assert.deepEqual(after?.plan, held.plan);
  assert.equal(after?.expiresAt, same.expiresAt);
});

test('"unchanged" is only believed when this phone asked about a revision', async () => {
  const link = { id: 'a'.repeat(64), key: 'b'.repeat(64) }, secret = 'c'.repeat(64);
  const client = shareClient(rng, async () => new Response(null, { status: 204 }));
  await assert.rejects(client.read(link, secret), { message: SHARE_UNAVAILABLE });
  assert.equal((await client.read(link, secret, 3)).plaintext, null);
});

test('a change made here goes up although the server copy is unchanged, and a save in between is merged, not overwritten', async () => {
  const { s, a, b } = await pair();
  const from = s.calls.length;
  await a.tick(keys[0], true);
  await a.sync();
  assert.equal(writes(s.calls.slice(from)), 1);
  assert.equal((await b.sync())?.plan.ticks[keys[0]].done, true);
  assert.equal((await a.read())?.unsent, undefined);
  // The server moves on between "unchanged" and the write: read it in full and try again.
  await a.tick(keys[1], true);
  s.conflictNextWrite();
  await a.sync();
  assert.equal((await b.sync())?.plan.ticks[keys[1]].done, true);
  assert.equal((await a.read())?.unsent, undefined);
});

test('what has not been sent yet is kept across a failed sync and a restart', async () => {
  const { s, a, owner } = await pair();
  s.offline(true);
  await a.tick(keys[0], true);
  await assert.rejects(a.sync());
  assert.deepEqual((await a.read())?.unsent, [keys[0]]);
  s.offline(false);
  const restarted = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid());
  const from = s.calls.length;
  await restarted.sync();
  assert.equal(writes(s.calls.slice(from)), 1);
  assert.equal((await restarted.read())?.unsent, undefined);
});

test('a local change asks for an early sync; a failed or empty one does not', async () => {
  const s = server(), owner = phone();
  let asked = 0;
  const a = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid(), Date.now, () => { asked++; });
  await a.invite();
  await a.tick(keys[0], true);
  assert.equal(asked, 1);
  await a.updateOwnerEvent((await a.read())!.plan.event);
  assert.equal(asked, 1);
  await a.updateOwnerEvent({ ...(await a.read())!.plan.event, date: '2028-06-13' });
  assert.equal(asked, 2);
  await assert.rejects(a.tick('no::such task', true));
  assert.equal(asked, 2);
  // The plan screen saves through updateProgress.
  await a.updateProgress(p => toggleDone(p, keys[1], '2026-12-26T12:00:00.000Z'));
  assert.equal(asked, 3);
  await a.updateProgress(p => p);
  assert.equal(asked, 3);
});

test('Stop with no connection is remembered through a restart, and a new invite clears the old share first', async () => {
  const { s, a, b, owner } = await pair();
  s.offline(true);
  assert.equal(await a.stop(), false);
  assert.equal(await a.read(), null);
  s.offline(false);
  const restarted = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid());
  assert.equal(await restarted.stopPending(), true);
  const fresh = await restarted.invite();
  assert.equal(s.rows().length, 1);
  assert.equal(s.rows()[0].id, fresh.link.id);
  assert.equal(await restarted.stopPending(), false);
  assert.equal(await b.sync(), null);
});

test('an unreadable saved queue is set aside, so Stop goes through, and the warning stays', async () => {
  for (const raw of ['[', '{}', '[{}]']) {
    const { s, owner } = await pair();
    let time = Date.now();
    const a = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid(), () => time);
    owner.data.set(PENDING_STOP_KEY, raw);
    assert.equal(await a.stop(), false, raw);
    assert.equal(await a.read(), null, raw);
    assert.equal(s.rows().length, 0, raw);
    assert.equal(owner.data.get(PENDING_STOP_KEY), '[]', raw);
    assert.deepEqual(JSON.parse(owner.data.get(UNREADABLE_STOPS_KEY)!).raws, [raw]);
    assert.match(await a.pendingEndNote() ?? '', /could not be read.*may still see/i);
    time += 90 * 86_400_000 - 1;
    assert.equal(await a.flushStops(), false, 'the share that may be lost can still be live');
    time += 1;
    assert.equal(await a.flushStops(), true);
    assert.equal(await a.pendingEndNote(), null);
    assert.deepEqual(JSON.parse(owner.data.get(UNREADABLE_STOPS_KEY)!).raws, [raw], 'never destroyed');
  }
});

test('the readable rows of a damaged queue are still stopped, and a second damaged queue keeps the first', async () => {
  const { s, a, owner } = await pair();
  const active = await a.read();
  owner.data.set(PENDING_STOP_KEY, JSON.stringify([{ link: active!.link, secret: active!.secret }, {}]));
  const first = owner.data.get(PENDING_STOP_KEY)!;
  assert.equal(await a.flushStops(), false);
  assert.equal(s.rows().length, 0);
  owner.data.set(PENDING_STOP_KEY, '[');
  assert.equal(await a.stopPending(), false);
  assert.deepEqual(JSON.parse(owner.data.get(UNREADABLE_STOPS_KEY)!).raws, [first, '[']);
  owner.data.set(UNREADABLE_STOPS_KEY, 'damaged');
  owner.data.set(PENDING_STOP_KEY, '{}');
  assert.equal(await a.stopPending(), false);
  assert.deepEqual(JSON.parse(owner.data.get(UNREADABLE_STOPS_KEY)!).raws, ['damaged', '{}']);
});

test('a queue that cannot be set aside is left exactly as it was', async () => {
  const { s, a, owner } = await pair();
  const active = await a.read();
  const write = owner.storage.setItem;
  owner.data.set(PENDING_STOP_KEY, '[');
  owner.storage.setItem = async (key: string, value: string) => {
    if (key === UNREADABLE_STOPS_KEY) throw new Error('full');
    await write(key, value);
  };
  const calls = s.calls.length;
  assert.equal(await a.flushStops(), false);
  assert.equal(await a.stopPending(), true);
  await assert.rejects(a.stop(), SharingNotice);
  assert.equal(owner.data.get(PENDING_STOP_KEY), '[');
  assert.deepEqual(await a.read(), active);
  assert.equal(s.calls.length, calls);
});

test('a pending Stop with no role, or mixed roles, still says the partner can see the plan', async () => {
  const { a, owner } = await pair();
  const active = await a.read();
  const row = { link: active!.link, secret: active!.secret };
  for (const rows of [[row], [{ ...row, role: 'owner' }, { ...row, role: 'joined' }], [{ ...row, role: 'owner' }, row], [{ ...row, role: 'someone-new' }]]) {
    owner.data.set(PENDING_STOP_KEY, JSON.stringify(rows));
    assert.match(await a.pendingEndNote() ?? '', /your partner can still see/i, JSON.stringify(rows.map(r => Object.keys(r))));
  }
});

test('Leave with no connection still ends it here and tells the inviting phone later', async () => {
  const { s, a, b } = await pair();
  s.offline(true);
  assert.equal(await b.leave(), false);
  assert.match(await b.pendingEndNote() ?? '', /left.*has not confirmed/i);
  assert.equal(await b.read(), null);
  s.offline(false);
  assert.equal(await b.flushStops(), true);
  assert.equal((await a.sync())?.partner, 'left');
  assert.equal(s.rows().length, 1);
});

test('the end date is kept, and mentioned only inside the last 14 days', async () => {
  const { s, a, owner } = await pair();
  const expiresAt = (await a.read())!.expiresAt!;
  assert.ok(expiresAt > 0);
  assert.equal(endingSoon({ expiresAt }, expiresAt - ENDING_WARNING_MS), null);
  assert.equal(endingSoon({ expiresAt }, expiresAt - ENDING_WARNING_MS + 1), expiresAt);
  assert.equal(endingSoon({}, expiresAt), null);
  const restarted = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid());
  assert.equal((await restarted.read())?.expiresAt, expiresAt);
});

test('no error shown or kept can quote what was being read', async () => {
  const { a, owner, s } = await pair();
  const held = (await a.read())!;
  // The server holds something this app cannot parse, with typed words inside it.
  const client = shareClient(rng, s.transport);
  await client.write(held.link, held.secret, 'call Rosa the florist', held.revision);
  const failure = await a.sync().then(() => assert.fail('must not sync'), error => error as Error);
  assert.match(failure.message, /Rosa/);
  assert.equal(sharingProblem(failure), 'Could not sync. Your changes are saved on this phone.');
  assert.equal(sharingProblem(new SharingNotice(OWNER_SHARE_ENDED)), OWNER_SHARE_ENDED);
  assert.ok(await sharingSession(owner.storage, s.client, 'a'.repeat(32), paid()).read());
  for (const file of ['src/sharing/runtime.ts', 'app/(tabs)/more/sharing.tsx'])
    assert.doesNotMatch(readFileSync(file, 'utf8'), /\b(e|error)\??\.message(?! === 'READ_TIMEOUT')/);
});

/** Two joined phones on one server. `ahead` sets the partner's clock wrong. */
async function joinedPair(ahead = 0) {
  const s = server(), owner = phone(), partner = phone();
  s.dated();
  let time = Date.now();
  const a = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid(), () => time);
  const b = sharingSession(partner.storage, s.client, 'b'.repeat(32), paid(), () => time + ahead);
  await b.join(inviteLink((await a.invite()).link));
  await a.sync();
  const later = (ms: number) => { time += ms; s.later(ms); };
  return { s, a, b, later, owner, partner, now: () => time };
}
const add = (id: string, text: string) => (p: ReturnType<typeof sharedProgress>) => ({ ...p, custom: [...p.custom, { id, windowId: 'wedding-week', text }] });
const reword = (id: string, text: string) => (p: ReturnType<typeof sharedProgress>) => ({ ...p, custom: p.custom.map(t => t.id === id ? { ...t, text } : t) });
const drop = (id: string) => (p: ReturnType<typeof sharedProgress>) => ({ done: Object.fromEntries(Object.entries(p.done).filter(([k]) => k !== `own::${id}`)), custom: p.custom.filter(t => t.id !== id) });
const seen = async (x: Awaited<ReturnType<typeof joinedPair>>['a']) => sharedProgress((await x.read())!.plan);
const puts = (s: ReturnType<typeof server>) => s.calls.filter(call => call.startsWith('PUT')).length;

test('a week with no signal on one phone loses nothing, and two settled phones stop sending', async () => {
  const { s, a, b, later } = await joinedPair();
  s.offline(true);
  await b.tick(keys[0], true);
  await b.updateProgress(add('florist', 'Fictional robot florist'));
  await assert.rejects(b.sync());
  s.offline(false);
  later(3 * 86400000);
  await a.tick(keys[1], true);
  await a.updateProgress(add('cake', 'Fictional robot cake'));
  await a.sync();
  later(4 * 86400000);
  await b.sync();
  await a.sync();
  for (const phone of [a, b]) {
    const progress = await seen(phone);
    assert.deepEqual(progress.custom.map(t => t.id).sort(), ['cake', 'florist']);
    assert.deepEqual(Object.keys(progress.done).sort(), [...keys].sort());
  }
  const settled = puts(s);
  await a.sync(); await b.sync(); await a.sync(); await b.sync();
  assert.equal(puts(s), settled);
});

test('a phone whose clock is an hour fast does not beat the later tap on the other phone', async () => {
  const { s, a, b, later } = await joinedPair(3600000);
  s.offline(true);
  await b.tick(keys[0], true);
  s.offline(false);
  later(60000);
  await a.tick(keys[0], true);
  later(60000);
  await a.tick(keys[0], false);
  await a.sync(); await b.sync(); await a.sync();
  for (const phone of [a, b]) assert.equal((await seen(phone)).done[keys[0]], undefined);
});

test('a phone whose clock is an hour slow still wins when its tap is the later one', async () => {
  const { a, b, later } = await joinedPair(-3600000);
  await a.tick(keys[0], true);
  await a.sync(); await b.sync();
  later(60000);
  await a.tick(keys[0], false);
  later(60000);
  await b.tick(keys[0], false);
  await b.tick(keys[0], true);
  await a.sync(); await b.sync(); await a.sync();
  for (const phone of [a, b]) assert.ok((await seen(phone)).done[keys[0]]);
});

test('with no server time to correct by, a phone a day ahead cannot park its tap in the future', async () => {
  const s = server(), owner = phone(), partner = phone(), time = Date.now();
  const a = sharingSession(owner.storage, s.client, 'a'.repeat(32), paid(), () => time);
  const b = sharingSession(partner.storage, s.client, 'b'.repeat(32), paid(), () => time + 86400000);
  await b.join(inviteLink((await a.invite()).link));
  await a.sync();
  await b.tick(keys[0], true);
  await b.sync();
  await a.sync();
  const tick = (await a.read())!.plan.ticks[keys[0]];
  assert.equal(tick.done, true);
  assert.ok(tick.at <= time + 3600000);
});

test('a removal never costs the words: Undo puts the task back as it was, ticked, on both phones', async () => {
  const { a, b, later } = await joinedPair();
  await a.updateProgress(add('florist', 'Fictional robot florist'));
  await a.tick('own::florist', true);
  await a.sync(); await b.sync();
  const held = (await seen(a)).custom;
  later(1000);
  await a.updateProgress(reword('florist', 'Fictional robot florist at nine'));
  later(1000);
  await b.updateProgress(drop('florist'));
  await b.sync(); await a.sync();
  assert.deepEqual((await seen(a)).custom, []);
  const notice = (await a.read())!.notices!.find(n => n.kind === 'removed')!;
  await a.undo(notice.id);
  await a.sync(); await b.sync();
  for (const phone of [a, b]) {
    const progress = await seen(phone);
    assert.deepEqual(progress.custom, held.map(t => ({ ...t, text: 'Fictional robot florist at nine' })));
    assert.ok(progress.done['own::florist']);
  }
});

test('both phones pressing Undo end on the same plan and then stay quiet', async () => {
  const { s, a, b, later } = await joinedPair();
  await a.updateProgress(add('florist', 'Fictional robot florist'));
  await a.sync(); await b.sync();
  later(1000);
  await b.updateProgress(reword('florist', 'Fictional words from the partner'));
  later(1000);
  await a.updateProgress(reword('florist', 'Fictional words from the owner'));
  await b.sync(); await a.sync(); await b.sync();
  const mine = (await a.read())!.notices!, theirs = (await b.read())!.notices!;
  assert.equal(mine.length, 1);
  assert.equal(theirs.length, 1);
  later(1000);
  await a.undo(mine[0].id);
  await b.undo(theirs[0].id);
  await a.sync(); await b.sync(); await a.sync();
  assert.deepEqual(await seen(a), await seen(b));
  assert.equal((await seen(a)).custom.length, 1);
  for (const phone of [a, b]) assert.deepEqual((await phone.read())!.notices ?? [], []);
  const settled = puts(s);
  await a.sync(); await b.sync();
  assert.equal(puts(s), settled);
});

test('beside a newer app an older one puts nothing, keeps her changes, and sends them after the update', async () => {
  const { s, a } = await joinedPair();
  const held = (await a.read())!;
  const theirs = { ...held.plan, futureThing: { kept: 'yes' } };
  const revision = await s.client.write(held.link, held.secret, JSON.stringify({ v: 2, ...theirs }), held.revision);
  assert.equal((await a.sync())?.outdated, true);
  const before = puts(s);
  await a.tick(keys[0], true);
  await a.updateProgress(add('florist', 'Fictional robot florist'));
  await a.updateOwnerEvent({ ...held.plan.event, name: 'Fictional new name' });
  await a.sync();
  assert.equal(puts(s), before);
  // What she did while the app was old is still marked as waiting to go.
  const waiting = (await a.read())!.unsent ?? [];
  for (const key of [keys[0], 'own::florist', 'event']) assert.ok(waiting.includes(key), key);
  await assert.rejects(a.newLink(), /Update the app/);
  assert.ok((await seen(a)).done[keys[0]]);
  // The update: this code can read the document now.
  await s.client.write(held.link, held.secret, JSON.stringify({ v: 1, ...theirs }), revision);
  const updated = (await a.sync())!;
  assert.equal(updated.outdated, undefined);
  const stored = JSON.parse((await s.client.read(held.link, held.secret)).plaintext!);
  assert.deepEqual(stored.futureThing, { kept: 'yes' });
  assert.equal(stored.event.name, 'Fictional new name');
  assert.equal(stored.ticks[keys[0]].done, true);
  assert.equal(stored.custom.florist.value.text, 'Fictional robot florist');
});

test('Leave sends what she ticked and wrote before it goes, and both keep what the screen says', async () => {
  const { a, b, partner } = await joinedPair();
  await b.updateProgress(add('florist', 'Fictional robot florist'));
  await b.tick(keys[0], true);
  assert.equal(await b.leave(), true);
  await a.sync();
  const progress = await seen(a);
  assert.ok(progress.done[keys[0]]);
  assert.deepEqual(progress.custom.map(t => t.id), ['florist']);
  assert.ok((await progressStore(partner.storage).read()).custom.some(t => t.id === 'florist'));
});

test('after Stop, her own later ticks are never called her partner’s', async () => {
  const { a, b, owner, now } = await joinedPair();
  await b.tick(keys[0], true);
  await b.updateProgress(add('florist', 'Fictional robot florist'));
  await b.sync(); await a.sync();
  const shared = activeSharing(owner.storage, a, async () => ({ id: 'event-1' }));
  assert.equal(await shared.stop(), true);
  await shared.update(p => toggleDone(p, keys[1], new Date(now()).toISOString()), async () => assert.fail('the kept shared plan answers'));
  const kept = (await shared.plan())!;
  assert.equal(kept.ticks[keys[0]].actor, 'b'.repeat(32));
  assert.equal(kept.ticks[keys[1]].actor, 'a'.repeat(32));
  // The same for tasks: theirs stays theirs, hers is signed by her phone.
  await shared.update(add('cake', 'Fictional robot cake'), async () => assert.fail('the kept shared plan answers'));
  const rows = (await shared.plan())!.custom!;
  assert.deepEqual([rows.florist.by, rows.florist.actor], ['b'.repeat(32), 'b'.repeat(32)]);
  assert.deepEqual([rows.cake.by, rows.cake.actor], ['a'.repeat(32), 'a'.repeat(32)]);
});

test('the owner is told that somebody joined, when, and how to end it', async () => {
  const { a, b, now } = await joinedPair();
  await b.sync();
  const mine = (await a.read())!, theirs = (await b.read())!;
  const told = phonesWords(mine, phonesState(mine, '', now())).lines;
  // A forwarded link is seen by its date and time, not only by "joined".
  assert.match(told[0], /^Your partner joined .*\d{1,2}:\d{2}/);
  assert.match(told[1], /Stop sharing/);
  assert.doesNotMatch(phonesWords(theirs, phonesState(theirs, '', now())).lines.join(' '), /Not them/);
});

test('the screen never says nobody joined until the server has been asked', async () => {
  const at = Date.UTC(2027, 0, 1), base = { role: 'owner', plan: fixture(), invitedAt: at, syncedAt: at, partner: 'waiting' } as unknown as ShareSession;
  assert.equal(phonesState(base, '', at + INVITE_MS - 1), 'waiting');
  assert.equal(phonesState(base, '', at + INVITE_MS), 'lapsed');
  assert.match(phonesWords(base, 'lapsed').lines[0], /^Open this app online/);
  assert.match(phonesWords({ ...base, syncedAt: at + INVITE_MS }, 'lapsed').lines[0], /^Nobody joined/);
  // A phone an hour slow still sees an ended share as ended.
  assert.equal(phonesState({ ...base, expiresAt: at + 1000, skew: 3600000 }, '', at), 'gone');
  assert.equal(phonesState(base, OWNER_SHARE_ENDED, at), 'gone');
  assert.equal(statusLine({ ...base, outdated: true }, false, at), 'Update the app to keep planning together.');
});

test('the note that sharing ended stays owed until a screen shows it', async () => {
  const { a, b, partner } = await joinedPair();
  await a.stop();
  assert.equal(await b.sync(), null);
  // Payments is focused and reads the share; then Plan reads it. Neither read takes the note.
  assert.equal(await endedUnseen(partner.storage, await b.read()), true);
  assert.equal(await endedUnseen(partner.storage, await b.read()), true);
  await endedNoteShown(partner.storage);
  assert.equal(await endedUnseen(partner.storage, await b.read()), false);
});

test('only the note itself takes the mark, and every screen that reads the share can show it', () => {
  const source = (file: string) => readFileSync(file, 'utf8');
  const notes = source('src/sharing/PartnerNotes.tsx');
  const [reader, shown] = notes.split('export function SharedNotices');
  assert.doesNotMatch(reader, /endedNoteShown\(|removeItem|setItem/);
  assert.match(shown, /if \(ended\) void endedNoteShown\(/);
  for (const file of ['app/(tabs)/plan/index.tsx', 'app/(tabs)/plan/wedding-week.tsx', 'app/(tabs)/payments/index.tsx', 'app/(tabs)/more/sharing.tsx']) {
    assert.match(source(file), /useShare\(/);
    assert.match(source(file), /<SharedNotices share=\{share\} \/>/, file);
  }
});

const said = async (x: Awaited<ReturnType<typeof joinedPair>>['a']) => {
  const session = (await x.read())!;
  return (session.notices ?? []).map(n => ({ id: n.id, ...noticeWords(n, session.plan) }));
};
async function shared(text: string) {
  const pairing = await joinedPair();
  await pairing.a.updateProgress(add('florist', text));
  await pairing.a.sync(); await pairing.b.sync();
  pairing.later(1000);
  return pairing;
}

test('a plain change by the partner names both versions, and Undo puts the old one back on both phones', async () => {
  const { a, b } = await shared('Fictional florist at ten');
  await b.updateProgress(reword('florist', 'Fictional florist at nine'));
  await b.sync(); await a.sync();
  const [note] = await said(a);
  assert.equal(note.text, 'Your partner changed “Fictional florist at ten” to “Fictional florist at nine”.');
  assert.equal(note.undo, 'Undo');
  await a.undo(note.id);
  await a.sync(); await b.sync();
  for (const phone of [a, b]) assert.equal((await seen(phone)).custom[0].text, 'Fictional florist at ten');
});

test('only when both phones changed it does the line say the partner changed it too', async () => {
  const { a, b, later } = await shared('Fictional florist at ten');
  await b.updateProgress(reword('florist', 'Fictional florist at nine'));
  later(1000);
  await a.updateProgress(reword('florist', 'Fictional florist at eight'));
  await b.sync(); await a.sync();
  assert.deepEqual((await said(a)).map(n => [n.text, n.undo]), [['Your partner changed this too. It now says “Fictional florist at eight”. The other version: “Fictional florist at nine”.', 'Use that version']]);
});

test('the same clash with their words the later ones still says both changed it', async () => {
  const { a, b, later } = await shared('Fictional florist at ten');
  await a.updateProgress(reword('florist', 'Fictional florist at eight'));
  later(1000);
  await b.updateProgress(reword('florist', 'Fictional florist at nine'));
  await b.sync(); await a.sync();
  assert.deepEqual((await said(a)).map(n => n.text), ['Your partner changed this too. It now says “Fictional florist at nine”. The other version: “Fictional florist at eight”.']);
});

test('a task she removed after the partner reworded it says so and can be brought back', async () => {
  const { a, b, later } = await shared('Fictional florist at ten');
  await b.updateProgress(reword('florist', 'Fictional florist at nine'));
  later(1000);
  await a.updateProgress(drop('florist'));
  await b.sync(); await a.sync();
  const [note] = await said(a);
  assert.equal(note.text, 'Your partner changed this too, and it is now removed. The other version: “Fictional florist at nine”.');
  await a.undo(note.id);
  assert.equal((await seen(a)).custom[0].text, 'Fictional florist at nine');
});

test('a task she removed that the partner reworded later comes back with a line, and can be removed again', async () => {
  // Her removal not yet sent when their words arrive, and already sent.
  for (const sentFirst of [false, true]) {
    const { a, b, later } = await shared('Fictional florist at ten');
    await a.updateProgress(drop('florist'));
    if (sentFirst) await a.sync();
    later(1000);
    await b.updateProgress(reword('florist', 'Fictional florist at nine'));
    await b.sync(); await a.sync();
    const [note] = await said(a);
    assert.deepEqual([note.text, note.undo], ['Your partner brought back “Fictional florist at nine”, which you removed.', 'Remove it again']);
    await a.undo(note.id);
    await a.sync(); await b.sync();
    assert.deepEqual([(await seen(a)).custom, (await seen(b)).custom], [[], []]);
  }
});

test('a task the partner removed and put back is never called one she removed', async () => {
  const { a, b, later } = await shared('Fictional florist at ten');
  later(1000);
  await b.updateProgress(drop('florist'));
  await b.sync(); await a.sync();
  later(1000);
  await b.updateProgress(add('florist', 'Fictional florist at ten'));
  await b.sync(); await a.sync();
  assert.equal((await said(a)).some(n => !!n.text?.includes('which you removed')), false);
  assert.equal((await seen(a)).custom.length, 1);
});

test('a task only this phone changed raises nothing, even when the partner wrote it first', async () => {
  const { a, b, later } = await joinedPair();
  await b.updateProgress(add('florist', 'Fictional words from the partner'));
  await b.sync(); await a.sync();
  // Something else of theirs arrives each time, so their old copy of this task is merged too.
  const meanwhile = async (id: string) => { later(1000); await b.updateProgress(add(id, `Fictional ${id}`)); await b.sync(); };
  await meanwhile('cake');
  await a.updateProgress(reword('florist', 'Fictional words from the owner'));
  await a.sync();
  assert.deepEqual(await said(a), []);
  await b.sync();
  await meanwhile('rings');
  await a.updateProgress(drop('florist'));
  await a.sync();
  assert.deepEqual(await said(a), []);
});

test('two changes by the partner before she looks still put back the words she started with', async () => {
  const { a, b, later } = await shared('Fictional first words');
  await b.updateProgress(reword('florist', 'Fictional second words'));
  await b.sync(); await a.sync();
  later(1000);
  await b.updateProgress(reword('florist', 'Fictional third words'));
  await b.sync(); await a.sync();
  const [note] = await said(a);
  assert.equal(note.text, 'Your partner changed “Fictional first words” to “Fictional third words”.');
  await a.undo(note.id);
  assert.equal((await seen(a)).custom[0].text, 'Fictional first words');
});

test('once she has reworded it herself the line keeps the old words but offers no Undo over hers', async () => {
  const { a, b, later } = await shared('Fictional first words');
  await b.updateProgress(reword('florist', 'Fictional partner words'));
  await b.sync(); await a.sync();
  later(1000);
  await a.updateProgress(reword('florist', 'Fictional newest words'));
  const [note] = await said(a);
  assert.equal(note.text, 'Your partner changed “Fictional first words” to “Fictional partner words”.');
  assert.equal(note.undo, undefined);
});

test('a task the partner only moved is said to be moved, not reworded', async () => {
  const { a, b } = await shared('Fictional florist');
  await b.updateProgress(p => ({ ...p, custom: p.custom.map(t => ({ ...t, windowId: '9-months' })) }));
  await b.sync(); await a.sync();
  assert.equal((await said(a))[0].text, 'Your partner moved “Fictional florist” to another part of the plan.');
});
