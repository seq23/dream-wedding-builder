import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sharingLifecycle } from '../src/sharing/lifecycle';
import { sharingRoute } from '../src/sharing/link';
import { sharingDetails } from '../src/sharing/details';
import { SHARED_PAYMENTS_KEY } from '../src/sharing/active';

/** A clock and timers the test moves by hand. */
function timers() {
  let time = 0;
  const waiting = new Set<{ at: number; run: () => void }>();
  const later = (run: () => void, ms: number) => { const timer = { at: time + ms, run }; waiting.add(timer); return () => { waiting.delete(timer); }; };
  const settle = () => new Promise<void>(resolve => setImmediate(resolve));
  async function pass(ms: number) {
    const end = time + ms;
    for (;;) {
      const next = [...waiting].filter(t => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      waiting.delete(next); time = next.at; next.run(); await settle();
    }
    time = end;
  }
  return { later, now: () => time, pass, settle, waiting };
}

test('an open phone syncs every minute for five minutes, then every five, and returning to it starts again', async () => {
  const t = timers(), at: number[] = [];
  const lifecycle = sharingLifecycle(async () => { at.push(t.now() / 1000); }, t.later, t.now);
  await t.settle(); // the opening sync has finished before the first minute passes
  await t.pass(900000);
  assert.deepEqual(at, [0, 60, 120, 180, 240, 300, 600, 900]);
  at.length = 0;
  await lifecycle.foreground();
  await t.pass(120000);
  assert.deepEqual(at, [900, 960, 1020]);
  lifecycle.stop();
  await lifecycle.foreground(); await t.pass(600000);
  assert.equal(at.length, 3);
  assert.equal(t.waiting.size, 0);
});

test('a change goes five seconds after the last tap, waits for a running sync, and requests never overlap', async () => {
  const t = timers();
  let calls = 0, running = 0, release = () => {};
  const lifecycle = sharingLifecycle(async () => { calls++; assert.equal(++running, 1); await new Promise<void>(resolve => { release = resolve; }); running--; }, t.later, t.now);
  const finish = async () => { release(); await t.settle(); };
  await finish();
  lifecycle.changed();
  await t.pass(4000);
  lifecycle.changed();
  await t.pass(4999);
  assert.equal(calls, 1);
  await t.pass(1);
  assert.equal(calls, 2);
  // Still running: the next change waits for it instead of being dropped.
  lifecycle.changed();
  await t.pass(5000);
  assert.equal(calls, 2);
  await finish();
  await t.pass(5000);
  assert.equal(calls, 3);
  await finish();
  lifecycle.changed();
  lifecycle.stop();
  await t.pass(600000);
  assert.equal(calls, 3);
});

test('fragment keys are routed locally for native and HTTPS links; unrelated routes stay untouched',()=>{
  const id='a'.repeat(64),key='b'.repeat(64);
  for (const url of [`https://weddingplannerfree.com/two-phones?id=${id}#${key}`,`dreamwedding://two-phones?id=${id}#${key}`]) {
    const route=new URL(sharingRoute(url),'https://local.test');
    assert.equal(route.pathname,'/more/sharing');
    assert.equal(new URL(route.searchParams.get('invite')!).hash,`#${key}`);
  }
  assert.equal(sharingRoute('/payments'),'/payments');
  assert.equal(sharingRoute(`dreamwedding://two-phones?id=${id}#wrong`),'/more/sharing?invite=invalid');
});

test('shared payment details are isolated by event and never overwrite personal amounts',async()=>{
  const data=new Map([['dw.payments.v1','personal']]);
  const storage={async getItem(k:string){return data.get(k)??null;},async setItem(k:string,v:string){data.set(k,v);}};
  const a=sharingDetails(storage,SHARED_PAYMENTS_KEY,'one',()=>({amount:0}));
  const b=sharingDetails(storage,SHARED_PAYMENTS_KEY,'two',()=>({amount:0}));
  await a.save({amount:123});
  assert.equal((await a.read()).amount,123);assert.equal((await b.read()).amount,0);
  assert.equal(data.get('dw.payments.v1'),'personal');
});

test('an unresponsive native purchase restore ends visibly without proceeding to invite',async()=>{
  const {sharingDeadline}=await import('../src/sharing/deadline');
  let invited=false;
  await assert.rejects((async()=>{await sharingDeadline(()=>new Promise<void>(()=>{}),5);invited=true;})(),/No connection/);
  assert.equal(invited,false);
  assert.equal(await sharingDeadline(async()=>7,5),7);
});
