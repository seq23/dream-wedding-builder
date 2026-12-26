import AsyncStorage from '@react-native-async-storage/async-storage';
import { getRandomBytes } from 'expo-crypto';
import { bytesToHex } from '@noble/ciphers/utils.js';
import { taskKey } from '@core/plan-progress';
import { eventStore } from '../billing/eventStore';
import { downloadStore } from '../billing/downloadStore';
import { purchases } from '../billing/current';
import { downloadedOwnerPlan } from '../billing/ownerPlan';
import { progressStore } from '../planTasks';
import { sharingDeadline } from './deadline';
import { restartableStart } from '../restartableStart';
import { firstOpen } from '../firstOpenTimes';
import { shareClient } from './client';
import { sharingProblem } from './notice';
import { sharedPlan, sharingSession, type SharedPlan, type VerifiedOwner } from './session';
import { keepInPersonalPlan } from './keep';
import { OWNER_PLAN_KEY, activeSharing } from './active';
const events = eventStore(AsyncStorage);
const listeners = new Set<() => void>();
export const watchSharing = (callback: () => void) => { listeners.add(callback); return () => { listeners.delete(callback); }; };
export const sharingChanged = () => { for (const callback of listeners) callback(); };
const edits = new Set<() => void>();
/** A change made on this phone that the other one has not seen: the sync timer brings the next run forward. */
export const watchEdits = (callback: () => void) => { edits.add(callback); return () => { edits.delete(callback); }; };
// The only write at start-up is the actor number, so a start that has not reached it may be begun again.
const startUp = restartableStart(async beforeWrite => {
    let actor = await AsyncStorage.getItem('dw.sharing.actor.v1');
    if (!actor) { beforeWrite(); actor = bytesToHex(getRandomBytes(16)); await AsyncStorage.setItem('dw.sharing.actor.v1', actor); }
    return sharingSession(AsyncStorage, shareClient(getRandomBytes), actor, async (): Promise<VerifiedOwner | null> => {
      const event = await events.active();
      if (!event?.fullPlan || !purchases.available) return null;
      // SDK metadata never grants access. Fetch all content through the verified
      // server door before constructing an invite; failure leaves the phone alone.
      const snapshot = await sharingDeadline(() => purchases.restore());
      const content = await downloadStore(AsyncStorage).refresh(snapshot.userId);
      const progress = await progressStore(AsyncStorage).read();
      const keys = new Set([...content.list.tasks.map(t => taskKey(t.window, t.text)), ...progress.custom.map(t => `own::${t.id}`)]);
      const ticks = Object.fromEntries(Object.entries(progress.done).filter(([key]) => keys.has(key)).map(([key, at]) => [key, { at: new Date(at).getTime(), actor: actor!, done: true }]));
      const custom = Object.fromEntries(progress.custom.map(t => [t.id, { value: t, at: Date.now(), actor: actor!, by: actor! }]));
      const rawOwner = await AsyncStorage.getItem(OWNER_PLAN_KEY);
      const previous = rawOwner ? sharedPlan(JSON.parse(rawOwner)) : null;
      return { buyer: snapshot.userId, ...(event.grant ? { event: event.grant } : {}), plan: { event: { id: event.id, name: event.name, date: event.date }, ...content,
        ticks: previous?.event.id === event.id ? previous.ticks : ticks,
        custom: previous?.event.id === event.id ? previous.custom : custom,
        history: await events.read(), joined: false } };
    }, Date.now, () => { for (const callback of edits) callback(); });
});
export const phoneSharing = () => startUp.get();
/** For a screen about to try its reads again: count it, and do not wait on the same stuck start. */
export function retryStart() { firstOpen.retried(); startUp.restart(); }
let access: ReturnType<typeof activeSharing> | undefined;
export async function activePlan() { return (await sharedAccess()).plan(); }
export async function sharedAccess() { return access ??= activeSharing(AsyncStorage, await phoneSharing(), events.active, () => downloadedOwnerPlan(AsyncStorage)); }
let syncing: Promise<void> | undefined;
let paused = false;
export async function pauseSharing() {
  paused = true;
  try { await syncing; } catch { /* clearing local data still works while offline */ }
  return () => { paused = false; sharingChanged(); };
}
export function syncSharing() {
  if (paused) return Promise.resolve();
  return syncing ??= (async () => {
    const session = await phoneSharing();
    if (await session.stopPending() && await session.flushStops()) sharingChanged();
    if (await session.read()) {
      try {
        await session.sync();
        if (purchases.available) await session.renew(() => sharingDeadline(() => purchases.appUserId()), plan => keepInPersonalPlan(AsyncStorage, plan));
        await AsyncStorage.removeItem('dw.sharing.error.v1');
      }
      catch (e) { await AsyncStorage.setItem('dw.sharing.error.v1', sharingProblem(e)); }
      sharingChanged();
      const { syncReminders } = await import('../localReminders');
      await syncReminders();
    }
  })().finally(() => { syncing = undefined; });
}
