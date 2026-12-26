import { parseLedger } from '../billing/eventStore';
import { validEventDate, type EventLedger } from '../billing/events';
import { parseFullPlan, type FullPlanList } from '@core/full-plan';
import { PLAN_WINDOWS } from '@core/dated-plan';
import { parseTraditionPack, type TraditionPack, type TraditionCustomTask } from '../traditionPacks';
import { ownTaskKey } from '../planTasks';
import { emptyProgress, type PlanProgress } from '@core/plan-progress';
import { taskKey } from '@core/plan-progress';
import type { DateStorage } from '../weddingDate';
import { ShareConflict, ShareMissing, ShareRefused, type Partner, type shareClient } from './client';
import { parseInvite, SHARE_UNAVAILABLE, validateLink, type ShareLink } from './crypto';
import { mergeTicks, stampTick, type SharedTicks } from './ticks';
import { SharingNotice } from './notice';

export const SHARE_SESSION_KEY = 'dw.sharing.session.v1';
/** The partner's secret, kept the moment Join is answered: the link cannot be used twice. */
export const PENDING_JOIN_KEY = 'dw.sharing.pending-join.v1';
export const OWNER_SHARE_ENDED = 'The shared copy has ended. Stop sharing, then send a new link.';
/** Shares this phone has ended that the server has not yet confirmed. Kept (and retried) until it does,
 * including across "Delete my plan", so an offline Stop is never forgotten. */
export const PENDING_STOP_KEY = 'dw.sharing.pending-stop.v1';
export const STOP_PENDING_NOTE = 'Sharing is stopped on this phone. The shared copy is removed the next time you open the app online. Until then your partner can still see it.';
/** Both phones are warned this long before the server deletes an unrenewed share. */
export const ENDING_WARNING_MS = 14 * 86400000;
/** A link can be joined for this long after it was made (SHARE_INVITE_MS on the server). */
export const INVITE_MS = 7 * 86400000;
export interface SharedEvent { id: string; name: string; date: string }
/** Payment amounts, purchase identities and download credentials never belong here.
 * Completion of payment tasks uses the same stamped ticks as every other task. */
export interface SharedCustom { at: number; actor: string; value: PlanProgress['custom'][number] | null }
export interface SharedPlan { history?: EventLedger; custom?: Record<string, SharedCustom>; packs?: TraditionPack[]; event: SharedEvent; list: FullPlanList; ticks: SharedTicks; joined: boolean }
export interface ShareSession {
  version: 1; role: 'owner' | 'joined'; link: ShareLink; secret: string; plan: SharedPlan;
  revision: number; syncedAt: number;
  /** Owner only: the partner's place, when the link was made, and when the purchase was last checked. */
  partner?: Partner; invitedAt?: number; renewTriedAt?: number;
  /** When the server deletes the shared copy, as it last said. */
  expiresAt?: number;
  /** What changed here that the server has not taken yet (tick and task keys, 'event', 'join'). */
  unsent?: string[];
}
/** The full plan as the server delivered it, the buyer id that proves it, and (for an extra event) its token. */
export interface VerifiedOwner { plan: SharedPlan; buyer: string; event?: string }
type Client = ReturnType<typeof shareClient>;
const record = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SharingNotice(SHARE_UNAVAILABLE);
  return value as Record<string, unknown>;
};
export function sharedPlan(value: unknown): SharedPlan {
  const raw = record(value), event = record(raw.event);
  const list = parseFullPlan(raw.list);
  if (!list || typeof event.id !== 'string' || !event.id || typeof event.name !== 'string'
    || !event.name.trim() || event.name.length > 140 || !validEventDate(event.date) || typeof raw.joined !== 'boolean') throw new SharingNotice(SHARE_UNAVAILABLE);
  // A strict projection keeps extra fields (including amounts/credentials) out of
  // both the encrypted document and the local shared-access cache.
  const keys = new Set(list.tasks.map(t => taskKey(t.window, t.text)));
  if (keys.size !== list.tasks.length) throw new SharingNotice(SHARE_UNAVAILABLE);
  const custom: Record<string, SharedCustom> = Object.create(null);
  if (raw.custom !== undefined) for (const [id, entry] of Object.entries(record(raw.custom))) {
    const item = record(entry);
    mergeTicks({}, { [id]: { at: Number(item.at), actor: String(item.actor), done: true } });
    let value: PlanProgress['custom'][number] | null = null;
    if (item.value !== null) {
      const task = record(item.value);
      if (task.id !== id || typeof task.text !== 'string' || !task.text.trim() || task.text.length > 140
        || !PLAN_WINDOWS.some(w => w.id === task.windowId)) throw new SharingNotice(SHARE_UNAVAILABLE);
      value = { id, text: task.text, windowId: String(task.windowId) };
      if (task.tradition !== undefined) {
        const tradition = record(task.tradition);
        if (typeof tradition.packId !== 'string' || typeof tradition.taskId !== 'string' || typeof tradition.text !== 'string'
          || typeof tradition.windowId !== 'string' || typeof tradition.source !== 'string') throw new SharingNotice(SHARE_UNAVAILABLE);
        if (!parseTraditionPack({ id: tradition.packId, tasks: [{ id: tradition.taskId, windowId: tradition.windowId, text: tradition.text, source: tradition.source }] })) throw new SharingNotice(SHARE_UNAVAILABLE);
        value = { ...value, tradition: { packId: tradition.packId, taskId: tradition.taskId, text: tradition.text, windowId: tradition.windowId, source: tradition.source } } as TraditionCustomTask;
      }
      keys.add(ownTaskKey(id));
    } else keys.add(ownTaskKey(id)); // tombstones may retain completion history
    custom[id] = { at: Number(item.at), actor: String(item.actor), value };
  }
  let packs: TraditionPack[] | undefined;
  if (raw.packs !== undefined) {
    if (!Array.isArray(raw.packs)) throw new SharingNotice(SHARE_UNAVAILABLE);
    packs = raw.packs.map(p => { const pack = parseTraditionPack(p); if (!pack) throw new SharingNotice(SHARE_UNAVAILABLE); return pack; });
  }
  const ticks = mergeTicks({}, record(raw.ticks) as SharedTicks);
  if (Object.keys(ticks).some(key => !keys.has(key))) throw new SharingNotice(SHARE_UNAVAILABLE);
  return { event: { id: event.id, name: event.name, date: event.date }, list, ticks, joined: raw.joined, ...(raw.custom !== undefined ? { custom } : {}), ...(packs ? { packs } : {}), ...(raw.history !== undefined ? { history: (() => { const h = parseLedger(JSON.stringify(raw.history)); /* Only this event's unlock record travels (plan: 'inside the event's private shared-plan backup'). Her other events and per-person extras stay on her phone. */ return { firstEventId: h.firstEventId === event.id ? h.firstEventId : null, extras: [], events: h.events.filter(e => e.id === event.id).map(e => ({ id:e.id,name:e.name,date:e.date,dateChanges:e.dateChanges,fullPlan:e.fullPlan })) }; })() } : {}) };
}
export function sharedProgress(plan: SharedPlan): PlanProgress {
  const progress = emptyProgress();
  progress.custom = Object.values(plan.custom ?? {}).flatMap(row => row.value ? [row.value] : []);
  for (const [key, tick] of Object.entries(plan.ticks)) if (tick.done) progress.done[key] = new Date(tick.at).toISOString();
  return progress;
}
function mergeCustom(a: SharedPlan['custom'] = {}, b: SharedPlan['custom'] = {}) {
  const result = { ...a };
  for (const [id, row] of Object.entries(b)) {
    const old = result[id];
    if (!old || row.at > old.at || (row.at === old.at && (row.actor > old.actor || (row.actor === old.actor && JSON.stringify(row.value) > JSON.stringify(old.value))))) result[id] = row;
  }
  return result;
}
function parseSession(raw: string | null): ShareSession | null {
  if (raw === null) return null;
  try {
    const value = record(JSON.parse(raw));
    if (value.version !== 1 || (value.role !== 'owner' && value.role !== 'joined')
      || !Number.isSafeInteger(value.revision) || Number(value.revision) < 1
      || !Number.isSafeInteger(value.syncedAt) || Number(value.syncedAt) < 0
      || typeof value.secret !== 'string' || !/^[a-f0-9]{64}$/.test(value.secret)) throw Error();
    const link = record(value.link);
    const partner = value.partner === 'waiting' || value.partner === 'joined' || value.partner === 'left' ? value.partner : undefined;
    const time = (key: 'invitedAt' | 'renewTriedAt' | 'expiresAt') => Number.isSafeInteger(value[key]) ? { [key]: Number(value[key]) } : {};
    return { version: 1, role: value.role, link: validateLink({ id: String(link.id), key: String(link.key) }), secret: value.secret,
      plan: sharedPlan(value.plan), revision: Number(value.revision), syncedAt: Number(value.syncedAt),
      ...(partner ? { partner } : {}), ...time('invitedAt'), ...time('renewTriedAt'), ...time('expiresAt'),
      ...(Array.isArray(value.unsent) && value.unsent.length ? { unsent: value.unsent.filter((k): k is string => typeof k === 'string') } : {}) };
  } catch { throw new SharingNotice(SHARE_UNAVAILABLE); }
}

/** The end date, only when it is near enough to say something about. */
export function endingSoon(session: Pick<ShareSession, 'expiresAt'>, now: number): number | null {
  return session.expiresAt !== undefined && session.expiresAt - now < ENDING_WARNING_MS ? session.expiresAt : null;
}
const edited = (session: ShareSession, plan: SharedPlan, keys: string[]): ShareSession =>
  ({ ...session, plan, ...(keys.length ? { unsent: [...new Set([...(session.unsent ?? []), ...keys])] } : {}) });
const sent = ({ unsent: _, ...session }: ShareSession): ShareSession => session;

/** One instance per phone. UI must use read() as a separate shared-plan overlay,
 * never copy it into the personal plan, purchase ledger or verified download cache.
 * `verifiedOwnerPlan` must come from the purchase coordinator's verified event,
 * never an SDK entitlement or an invite. This module creates no purchase grants.
 * A foreground coordinator calls sync() (sharingLifecycle); `onEdit` asks it to do so soon.
 */
export function sharingSession(storage: DateStorage, client: Client, actor: string, verifiedOwnerPlan: () => Promise<VerifiedOwner | null>, now = Date.now, onEdit: () => void = () => {}) {
  let queue: Promise<unknown> = Promise.resolve();
  const save = async (value: ShareSession | null) => { await storage.setItem(SHARE_SESSION_KEY, value ? JSON.stringify(value) : 'null'); };
  // Null tombstones use setItem so this store needs only the same atomic write
  // contract as the rest of the app. A deleted key and a null value mean no access.
  const current = async () => {
    const raw = await storage.getItem(SHARE_SESSION_KEY);
    return raw === 'null' ? null : parseSession(raw);
  };
  function serial<T>(job: () => Promise<T>): Promise<T> {
    const result = queue.then(job);
    queue = result.catch(() => {});
    return result;
  }
  interface PendingStop { link: ShareLink; secret: string }
  async function pendingStops(): Promise<PendingStop[]> {
    const raw = await storage.getItem(PENDING_STOP_KEY);
    try {
      const value: unknown = JSON.parse(raw ?? '[]');
      return !Array.isArray(value) ? [] : value.flatMap(row => {
        try { const item = record(row), link = record(item.link); return typeof item.secret === 'string' && /^[a-f0-9]{64}$/.test(item.secret) ? [{ link: validateLink({ id: String(link.id), key: String(link.key) }), secret: item.secret }] : []; }
        catch { return []; }
      });
    } catch { return []; }
  }
  const keepStops = (stops: PendingStop[]) => storage.setItem(PENDING_STOP_KEY, JSON.stringify(stops));
  /** True when the server has confirmed every share this phone ended. */
  async function flush(): Promise<boolean> {
    const stops = await pendingStops();
    if (!stops.length) return true;
    const left: PendingStop[] = [];
    for (const stop of stops) {
      try { await client.remove(stop.link, stop.secret); }
      catch (error) { if (!(error instanceof ShareMissing)) left.push(stop); }
    }
    await keepStops(left);
    return !left.length;
  }
  /** Written down first, then the shared plan is dropped, then the server is told: nothing in between can lose it. */
  async function end(session: ShareSession): Promise<boolean> {
    await keepStops([...(await pendingStops()), { link: session.link, secret: session.secret }]);
    await save(null);
    return flush();
  }
  async function requireSession() {
    const session = await current();
    if (!session) throw new SharingNotice(SHARE_UNAVAILABLE);
    return session;
  }
  async function verified(): Promise<VerifiedOwner> {
    const owner = await verifiedOwnerPlan();
    if (!owner) throw new SharingNotice('The full plan is needed to invite your partner.');
    return owner;
  }
  /** Makes the server copy and the new link; a phone that cannot keep the secret takes the copy back down. */
  async function open(owner: VerifiedOwner, plan: SharedPlan, replace: boolean): Promise<ShareSession> {
    const { link, secret } = await client.create(JSON.stringify(plan), owner.buyer, { replace, event: owner.event });
    const at = now();
    const session: ShareSession = { version: 1, role: 'owner', link, secret, plan, revision: 1, syncedAt: at, partner: 'waiting', invitedAt: at, renewTriedAt: at };
    try { await save(session); }
    catch (error) { await client.remove(link, secret).catch(() => {}); throw error; }
    return session;
  }
  const pendingJoin = async (id: string): Promise<string | undefined> => {
    try {
      const value = record(JSON.parse(await storage.getItem(PENDING_JOIN_KEY) ?? 'null'));
      return value.id === id && typeof value.secret === 'string' ? value.secret : undefined;
    } catch { return undefined; }
  };
  async function synchronize(): Promise<ShareSession | null> {
    const local = await current();
    if (!local) return null;
    try {
      let held: number | undefined = local.revision;
      for (let attempt = 0; attempt < 3; attempt++) {
        const latest = await client.read(local.link, local.secret, held);
        const about = { ...(local.role === 'owner' && latest.partner ? { partner: latest.partner } : {}), ...(latest.expiresAt ? { expiresAt: latest.expiresAt } : {}) };
        let plan = local.plan, unchanged = latest.plaintext === null && !local.unsent?.length;
        if (latest.plaintext !== null) {
          const remote = sharedPlan(JSON.parse(latest.plaintext));
          if (remote.event.id !== local.plan.event.id) throw new SharingNotice(SHARE_UNAVAILABLE);
          // The owner controls event metadata and the delivered list; joining can
          // only acknowledge acceptance and change ticks. A new owner list is a
          // separate verified-event update, never accepted from the joined phone.
          const base = local.role === 'owner' ? local.plan : remote;
          const ticks = mergeTicks(local.plan.ticks, remote.ticks);
          const custom = mergeCustom(local.plan.custom, remote.custom);
          plan = sharedPlan({ ...base, ticks, ...(Object.keys(custom).length ? { custom } : {}), joined: local.role === 'joined' || local.plan.joined || remote.joined });
          unchanged = JSON.stringify(plan) === JSON.stringify(remote);
        }
        let revision = latest.revision;
        if (!unchanged) {
          try { revision = await client.write(local.link, local.secret, JSON.stringify(plan), latest.revision); }
          // Someone saved in between: read their copy in full and merge again.
          catch (error) { if (error instanceof ShareConflict) { held = undefined; continue; } throw error; }
        }
        const next = { ...sent(local), ...about, plan, revision, syncedAt: now() };
        await save(next);
        return next;
      }
      throw new SharingNotice('Your ticks are saved on this phone. Try syncing again.');
    } catch (error) {
      if (error instanceof ShareMissing && local.role === 'joined') { await save(null); return null; }
      if (error instanceof ShareMissing) throw new SharingNotice(OWNER_SHARE_ENDED);
      // No access is revoked for an outage or timeout; pending ticks stay local.
      throw error;
    }
  }
  return {
    read: current,
    drain: () => serial(current),
    /** Retries any Stop or Leave the server has not confirmed. True when none is left. */
    flushStops: () => serial(flush),
    stopPending: () => serial(async () => (await pendingStops()).length > 0),
    /** `replace` ends a share this purchase already has, for a phone that lost its secret. */
    invite: (options: { replace?: boolean } = {}) => serial(async () => {
      if (await current()) throw new SharingNotice('Leave or stop the current shared plan first.');
      await flush();
      const owner = await verified();
      return open(owner, sharedPlan({ ...owner.plan, joined: false }), options.replace === true);
    }),
    /** A fresh link for the plan being shared. The old link, and a phone that joined with it, stop working. */
    newLink: () => serial(async () => {
      const session = await requireSession();
      if (session.role !== 'owner') throw new SharingNotice('Only the inviting phone can make a new link.');
      return open(await verified(), sharedPlan({ ...session.plan, joined: false }), true);
    }),
    /** Checks the invite before the acceptance button. It asks the server nothing: the link is used by Join. */
    inspect: async (invite: string) => { parseInvite(invite); },
    join: (invite: string) => serial(async () => {
      if (await current()) throw new SharingNotice('Leave or stop the current shared plan first.');
      const link = parseInvite(invite);
      let secret = await pendingJoin(link.id);
      if (!secret) {
        secret = await client.join(link);
        await storage.setItem(PENDING_JOIN_KEY, JSON.stringify({ id: link.id, secret }));
      }
      let latest;
      try { latest = await client.read(link, secret); }
      catch (error) { if (error instanceof ShareMissing) await storage.setItem(PENDING_JOIN_KEY, 'null'); throw error; }
      // A read that named no revision always carries the plan.
      const plan = sharedPlan({ ...sharedPlan(JSON.parse(latest.plaintext ?? 'null')), joined: true });
      await save({ version: 1, role: 'joined', link, secret, plan, revision: latest.revision, syncedAt: now(), unsent: ['join'] });
      await storage.setItem(PENDING_JOIN_KEY, 'null');
      // Join is durable even if the acknowledgement meets a network outage.
      // Let the caller show that syncing is pending and offer a retry.
      return synchronize();
    }),
    /** Once a day, on the inviting phone: keeps the share alive while the purchase stands. The attempt is
     * noted first, so an answer that is unsure waits for tomorrow instead of asking every minute. */
    renew: (buyer: () => Promise<string>, keep: (plan: SharedPlan) => Promise<void>) => serial(async () => {
      const session = await current();
      if (session?.role !== 'owner') return;
      const since = now() - (session.renewTriedAt ?? 0);
      if (since >= 0 && since < 86400000) return;
      await save({ ...session, renewTriedAt: now() });
      try {
        const expiresAt = await client.renew(session.link, session.secret, await buyer());
        await save({ ...session, renewTriedAt: now(), expiresAt });
      }
      catch (error) {
        if (!(error instanceof ShareRefused) || error.code !== 'refunded') return;
        await keep(session.plan);
        await save(null);
        throw error;
      }
    }),
    tick: (key: string, done: boolean) => serial(async () => {
      const session = await requireSession();
      const plan = sharedPlan({ ...session.plan, ticks: stampTick(session.plan.ticks, key, done, actor, now()) });
      await save(edited(session, plan, [key]));
      onEdit();
      return plan;
    }),
    updateOwnerEvent: (event: SharedEvent) => serial(async () => {
      const session = await requireSession();
      if (session.role !== 'owner' || event.id !== session.plan.event.id) throw new SharingNotice(SHARE_UNAVAILABLE);
      const plan = sharedPlan({ ...session.plan, event });
      if (JSON.stringify(plan.event) === JSON.stringify(session.plan.event)) return;
      await save(edited(session, plan, ['event']));
      onEdit();
    }),
    updateProgress: (change: (p: PlanProgress) => PlanProgress) => serial(async () => {
      const session = await requireSession(), before = sharedProgress(session.plan), after = change(before);
      const custom = { ...session.plan.custom }, changed: string[] = [];
      for (const id of new Set([...before.custom.map(t => t.id), ...after.custom.map(t => t.id)])) {
        const value = after.custom.find(t => t.id === id) ?? null;
        if (JSON.stringify(value) !== JSON.stringify(before.custom.find(t => t.id === id) ?? null)) {
          custom[id] = { value, actor, at: Math.max(now(), (custom[id]?.at ?? -1) + 1) };
          changed.push(ownTaskKey(id));
        }
      }
      let ticks = session.plan.ticks;
      for (const key of new Set([...Object.keys(before.done), ...Object.keys(after.done)]))
        if (!!before.done[key] !== !!after.done[key]) { ticks = stampTick(ticks, key, !!after.done[key], actor, now()); changed.push(key); }
      const plan = sharedPlan({ ...session.plan, custom, ticks });
      await save(edited(session, plan, changed));
      if (changed.length) onEdit();
      return sharedProgress(plan);
    }),
    sync: () => serial(synchronize),
    /** Ends the share. Works with no connection: the phone remembers and retries. True when the server
     * has confirmed it, false while it is still waiting to. */
    stop: (preserve?: (plan: SharedPlan) => Promise<void>) => serial(async () => {
      const session = await requireSession();
      if (session.role !== 'owner') throw new SharingNotice('Only the inviting phone can stop sharing.');
      if (preserve) await preserve(session.plan);
      return end(session);
    }),
    /** Offline never traps anyone: access goes now, and the inviting phone is told when this one is online. */
    leave: () => serial(async () => {
      const session = await requireSession();
      if (session.role !== 'joined') throw new SharingNotice('Stop sharing before leaving the inviting phone.');
      return end(session);
    }),
  };
}
