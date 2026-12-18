// The full plan code on the phone (src/billing/webUnlock.ts, checkout 'review', the full-plan screen): how it breaks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WEB_CODE_ALPHABET, WEB_UNLOCK_LINK, WEB_UNLOCK_MESSAGES, WEB_UNLOCK_URL, cleanWebCode, redeemWebCode, showWebCode, webCodeAllowed, webCodeOpen } from '../src/billing/webUnlock';

const CODE = 'ABCDE23456', ID = `$RCAnonymousID:${'a'.repeat(32)}`;
const answer = (status: number, body: object) => (async () => Response.json(body, { status })) as unknown as typeof fetch;

test('no network, a switched-off door or any odd answer hides the link or says "try again"; never "paid"', async () => {
  const offline = (async () => { throw Error('offline'); }) as unknown as typeof fetch;
  assert.equal(await webCodeOpen(offline), false);
  assert.equal(await webCodeOpen(answer(404, { error: 'NOT_FOUND' })), false);
  assert.equal(await webCodeOpen(answer(405, {})), false);
  assert.equal(await webCodeOpen(answer(200, { open: true })), true);
  assert.equal(await redeemWebCode(CODE, ID, offline), 'tryAgain');
  assert.equal(await redeemWebCode(CODE, ID, answer(404, { error: 'NOT_FOUND' })), 'tryAgain');
  assert.equal(await redeemWebCode(CODE, ID, answer(503, { error: 'TRY_AGAIN' })), 'tryAgain');
  assert.equal(await redeemWebCode(CODE, ID, answer(200, { maybe: true })), 'tryAgain');
  assert.equal(await redeemWebCode(CODE, ID, answer(403, { error: 'USED_UP' })), 'usedUp');
  assert.equal(await redeemWebCode(CODE, ID, answer(403, { error: 'NOT_ACTIVE' })), 'notActive');
  assert.equal(await redeemWebCode(CODE, ID, answer(403, { error: 'WRONG_CODE' })), 'wrong');
  assert.equal(await redeemWebCode(CODE, ID, answer(429, { error: 'SLOW_DOWN' })), 'slow');
  assert.equal(await redeemWebCode(CODE, ID, answer(200, { unlocked: true })), 'unlocked');
});

test('the code is read the way the order page prints it: any case, with a dash or spaces; only the server alphabet', () => {
  assert.equal(cleanWebCode('abcde-23456'), CODE);
  assert.equal(cleanWebCode(' ABCDE 23456 '), CODE);
  assert.equal(showWebCode('abcde23456'), 'ABCDE-23456');
  assert.equal(showWebCode('abc'), 'ABC');
  assert.equal(WEB_CODE_ALPHABET.match(/[ILO01]/), null, 'no lookalike characters');
});

test('only the code and the anonymous purchase ID leave the phone, and only for a well-formed code and an anonymous ID', async () => {
  const seen: { url: string; body: string }[] = [];
  const spy = (async (url: string, init?: RequestInit) => { seen.push({ url, body: String(init?.body ?? '') }); return Response.json({ unlocked: true }); }) as unknown as typeof fetch;
  assert.equal(await redeemWebCode('ABCDE', ID, spy), 'wrong');
  assert.equal(await redeemWebCode('ABCDE1234O', ID, spy), 'wrong', 'a 1 or an O is never in a code');
  assert.equal(await redeemWebCode(CODE, null, spy), 'tryAgain');
  assert.equal(await redeemWebCode(CODE, 'her@email.com', spy), 'tryAgain');
  assert.equal(seen.length, 0);
  await redeemWebCode('abcde-23456', ID, spy);
  assert.equal(seen[0].url, WEB_UNLOCK_URL);
  assert.deepEqual(JSON.parse(seen[0].body), { code: CODE, app_user_id: ID });
});

test('iOS and Android, store open, unpaid, never on the new-event screen', () => {
  assert.equal(webCodeAllowed('ios', true, false, false), true);
  assert.equal(webCodeAllowed('android', true, false, false), true);
  const closed: [string, boolean, boolean, boolean][] = [['web', true, false, false], ['ios', false, false, false], ['android', true, true, false], ['ios', true, false, true]];
  for (const [os, store, paid, newEvent] of closed) assert.equal(webCodeAllowed(os, store, paid, newEvent), false, os);
});

test('the screen asks the server first, verifies through the purchase door, and never points at buying outside the store', () => {
  const screen = readFileSync('app/(tabs)/more/full-plan.tsx', 'utf8');
  assert.match(screen, /if \(webCodeAllowed\(Platform\.OS, purchases\.available, draft\.locked, newEvent\)\) void webCodeOpen\(\)/);
  assert.match(screen, /\{webWindow && !locked \?/);
  assert.match(screen, /kind === 'web'[\s\S]*?redeemWebCode[\s\S]*?await phoneCheckout\.review\(eventName, date\)/);
  const words = [WEB_UNLOCK_LINK, ...Object.values(WEB_UNLOCK_MESSAGES)].join(' ');
  assert.doesNotMatch(words, /web|site|\$|price|buy|cheaper|weddingplannerfree/i);
  const module = readFileSync('src/billing/webUnlock.ts', 'utf8').split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
  assert.doesNotMatch(module, /Linking|openURL|https:\/\/weddingplannerfree\.com\/(shop|full-plan|planner)/);
});
