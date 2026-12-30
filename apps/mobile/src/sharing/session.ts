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
import { mergeTicks, stampTick, type SharedTick, type SharedTicks } from './ticks';
import { canonical, sameTask, keepNotices, mergePlans, PLAN_VERSION, UPDATE_APP, type PlanNotice } from './merge';
import { keepOwnTasks } from './keep';
import { SharingNotice } from './notice';

export const SHARE_SESSION_KEY = 'dw.sharing.session.v1';
/** The partner's secret, kept the moment Join is answered: the link cannot be used twice. */
export const PENDING_JOIN_KEY = 'dw.sharing.pending-join.v1';
export const OWNER_SHARE_ENDED = 'The shared copy has ended. Stop sharing, then send a new link.';
/** Shares this phone has ended that the server has not yet confirmed. Kept (and retried) until it does,
 * including across "Delete my plan", so an offline Stop is never forgotten. */
export const PENDING_STOP_KEY = 'dw.sharing.pending-stop.v1';
export const STOP_PENDING_NOTE = 'Sharing is stopped on this phone. The shared copy is removed the next time you open the app online. Until then your partner can still see it.';
/** A damaged pending queue is moved here whole, never deleted. */
export const UNREADABLE_STOPS_KEY = 'dw.sharing.unreadable-stops.v1';
export const UNREADABLE_STOP_NOTE = 'An earlier sharing change on this phone could not be read, so the server has not confirmed it. Your partner may still see that shared plan.';
/** The server deletes a share this long after its last renewal (SHARE_LIFE_MS in lib/plan-share.ts). */
const SHARE_LIFE_MS = 90 * 86400000;
/** Both phones are warned this long before the server deletes an unrenewed share. */
export const ENDING_WARNING_MS = 14 * 86400000;
/** A link can be joined for this long after it was made (SHARE_INVITE_MS on the server). */
export const INVITE_MS = 7 * 86400000;
/** Set when the partner's share ends on its own or they leave, so the screen can say so once. */
export const SHARE_ENDED_KEY = 'dw.sharing.ended.v1';
/** Whether that note is still owed. Reading never takes the mark. */
export const endedUnseen = async (storage: DateStorage, session: ShareSession | null) => !session && !!(await storage.getItem(SHARE_ENDED_KEY));
/** The mark is taken by the screen that put the note up, and by nothing else. */
export const endedNoteShown = (storage: DateStorage) => storage.setItem(SHARE_ENDED_KEY, '');
export interface SharedEvent { id: string; name: string; date: string }
/** Payment amounts, purchase identities and download credentials never belong here.
 * Completion of payment tasks uses the same stamped ticks as every other task. */
/** `by` is the phone that first wrote the task; `actor` the one that last changed it. */
export interface SharedCustom { at: number; actor: string; by?: string; value: PlanProgress['custom'][number] | null }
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
  /** Server clock minus this phone's clock, from the last answer. Stamps are corrected by it. */
  skew?: number;
  /** For each unsent key, the tick as both phones last agreed it. */
  before?: Record<string, SharedTick | null>;
  /** For each own task reworded, moved or removed and not yet sent: the row as last agreed. */
  agreed?: Record<string, SharedCustom | null>;
  /** What the other phone replaced, to put back for 30 days. */
  notices?: PlanNotice[];
  /** The other phone writes a newer document than this app understands: read only until updated. */
  outdated?: true;
  /** Owner only: when the partner joined, as the server says. */
  partnerJoinedAt?: number;
}
/** The full plan as the server delivered it, the buyer id that proves it, and (for an extra event) its token. */
export interface VerifiedOwner { plan: SharedPlan; buyer: string; event?: string }
type Client = ReturnType<typeof shareClient>;
const record = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SharingNotice(SHARE_UNAVAILABLE);
  return value as Record<string, unknown>;
};
export function sharedPlan(value: unknown, keepUnknown = false): SharedPlan {
  const raw = record(value), event = record(raw.event);
  // A newer app's extra fields travel back untouched. Anything built on this
  // phone takes the strict path, so amounts and credentials never start travelling.
  const carried = <T extends object>(from: T): Partial<T> => (keepUnknown ? { ...from } : {});
  const list = parseFullPlan(raw.list);
  if (!list || typeof event.id !== 'string' || !event.id || typeof event.name !== 'string'
    || !event.name.trim() || event.name.length > 140 || !validEventDate(event.date) || typeof raw.joined !== 'boolean') throw new SharingNotice(SHARE_UNAVAILABLE);
  // A strict projection keeps extra fields (including amounts/credentials) out of
  // both the encrypted document and the local shared-access cache.
  if (new Set(list.tasks.map(t => taskKey(t.window, t.text))).size !== list.tasks.length) throw new SharingNotice(SHARE_UNAVAILABLE);
  const custom: Record<string, SharedCustom> = Object.create(null);
  if (raw.custom !== undefined) for (const [id, entry] of Object.entries(record(raw.custom))) {
    const item = record(entry);
    mergeTicks({}, { [id]: { at: Number(item.at), actor: String(item.actor), done: true } });
    let value: PlanProgress['custom'][number] | null = null;
    if (item.value !== null) {
      const task = record(item.value);
      if (task.id !== id || typeof task.text !== 'string' || !task.text.trim() || task.text.length > 140
        || !PLAN_WINDOWS.some(w => w.id === task.windowId)) throw new SharingNotice(SHARE_UNAVAILABLE);
      value = { ...carried(task), id, text: task.text, windowId: String(task.windowId) };
      if (task.tradition !== undefined) {
        const tradition = record(task.tradition);
        if (typeof tradition.packId !== 'string' || typeof tradition.taskId !== 'string' || typeof tradition.text !== 'string'
          || typeof tradition.windowId !== 'string' || typeof tradition.source !== 'string') throw new SharingNotice(SHARE_UNAVAILABLE);
        if (!parseTraditionPack({ id: tradition.packId, tasks: [{ id: tradition.taskId, windowId: tradition.windowId, text: tradition.text, source: tradition.source }] })) throw new SharingNotice(SHARE_UNAVAILABLE);
        value = { ...value, tradition: { packId: tradition.packId, taskId: tradition.taskId, text: tradition.text, windowId: tradition.windowId, source: tradition.source } } as TraditionCustomTask;
      }
    }
    const by = typeof item.by === 'string' && /^[a-f0-9]{32}$/.test(item.by) ? { by: item.by } : {};
    custom[id] = { ...carried(item), at: Number(item.at), actor: String(item.actor), ...by, value };
  }
  let packs: TraditionPack[] | undefined;
  if (raw.packs !== undefined) {
    if (!Array.isArray(raw.packs)) throw new SharingNotice(SHARE_UNAVAILABLE);
    packs = raw.packs.map(p => { const pack = parseTraditionPack(p); if (!pack) throw new SharingNotice(SHARE_UNAVAILABLE); return keepUnknown ? p as TraditionPack : pack; });
  }
  const ticks = mergeTicks({}, record(raw.ticks) as SharedTicks);
  // A tick on a task no longer in the list is kept and hidden, never refused.
  return { ...carried(raw), event: { ...carried(event), id: event.id, name: event.name, date: event.date }, list: keepUnknown ? raw.list as FullPlanList : list, ticks, joined: raw.joined, ...(raw.custom !== undefined ? { custom } : {}), ...(packs ? { packs } : {}), ...(raw.history !== undefined ? { history: (() => { const h = parseLedger(JSON.stringify(raw.history)); /* Only this event's unlock record travels (plan: 'inside the event's private shared-plan backup'). Her other events and per-person extras stay on her phone. */ return { firstEventId: h.firstEventId === event.id ? h.firstEventId : null, extras: [], events: h.events.filter(e => e.id === event.id).map(e => ({ id:e.id,name:e.name,date:e.date,dateChanges:e.dateChanges,fullPlan:e.fullPlan })) }; })() } : {}) };
}
export function sharedProgress(plan: SharedPlan): PlanProgress {
  const progress = emptyProgress();
  progress.custom = Object.values(plan.custom ?? {}).flatMap(row => row.value ? [row.value] : []);
  const listed = new Set([...plan.list.tasks.map(t => taskKey(t.window, t.text)), ...Object.keys(plan.custom ?? {}).map(ownTaskKey)]);
  for (const [key, tick] of Object.entries(plan.ticks)) if (tick.done && listed.has(key)) progress.done[key] = new Date(tick.at).toISOString();
  return progress;
}
/** The document that travels, with the version that wrote it. */
const wire = (plan: SharedPlan) => JSON.stringify({ v: PLAN_VERSION, ...plan });
/** 'newer': written by an app this one must not write over. */
function readWire(plaintext: string | null): SharedPlan | 'newer' {
  const { v, ...plan } = record(JSON.parse(plaintext ?? 'null'));
  return typeof v === 'number' && v > PLAN_VERSION ? 'newer' : sharedPlan(plan, true);
}
/** A notice this phone wrote; one that cannot be read is dropped rather than losing the share. */
function notice(value: unknown): value is PlanNotice {
  const n = value as Record<string, any> | null;
  if (!n || typeof n !== 'object' || typeof n.id !== 'string' || !Number.isSafeInteger(n.at)) return false;
  if (n.kind === 'removed' || n.kind === 'edited') return typeof n.taskId === 'string' && typeof n.task?.text === 'string' && typeof n.task?.windowId === 'string'
    && (n.to === undefined || typeof n.to?.text === 'string');
  if (n.kind === 'tick') return typeof n.key === 'string' && typeof n.done === 'boolean';
  return n.kind === 'date' && typeof n.date === 'string' && validEventDate(n.date);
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
    const time = (key: 'invitedAt' | 'renewTriedAt' | 'expiresAt' | 'skew' | 'partnerJoinedAt') => Number.isSafeInteger(value[key]) ? { [key]: Number(value[key]) } : {};
    return { version: 1, role: value.role, link: validateLink({ id: String(link.id), key: String(link.key) }), secret: value.secret,
      plan: sharedPlan(value.plan, true), revision: Number(value.revision), syncedAt: Number(value.syncedAt),
      ...(partner ? { partner } : {}), ...time('invitedAt'), ...time('renewTriedAt'), ...time('expiresAt'), ...time('skew'), ...time('partnerJoinedAt'),
      ...(value.before && typeof value.before === 'object' ? { before: value.before as Record<string, SharedTick | null> } : {}),
      ...(value.agreed && typeof value.agreed === 'object' ? { agreed: value.agreed as Record<string, SharedCustom | null> } : {}),
      ...(Array.isArray(value.notices) ? { notices: value.notices.filter(notice) } : {}),
      ...(value.outdated === true ? { outdated: true as const } : {}),
      ...(Array.isArray(value.unsent) && value.unsent.length ? { unsent: value.unsent.filter((k): k is string => typeof k === 'string') } : {}) };
  } catch { throw new SharingNotice(SHARE_UNAVAILABLE); }
}

/** The end date, only when it is near enough to say something about. */
export function endingSoon(session: Pick<ShareSession, 'expiresAt'>, now: number): number | null {
  return session.expiresAt !== undefined && session.expiresAt - now < ENDING_WARNING_MS ? session.expiresAt : null;
}
function edited(session: ShareSession, plan: SharedPlan, keys: string[]): ShareSession {
  if (!keys.length) return { ...session, plan };
  const before = { ...session.before };
  for (const key of keys) if (!Object.hasOwn(before, key)) before[key] = session.plan.ticks[key] ?? null;
  const agreed = { ...session.agreed };
  for (const [id, row] of Object.entries(plan.custom ?? {})) {
    const old = session.plan.custom?.[id];
    if (!sameTask(row.value, old?.value ?? null) && !Object.hasOwn(agreed, id)) agreed[id] = old ?? null;
  }
  return { ...session, plan, before, agreed, unsent: [...new Set([...(session.unsent ?? []), ...keys])] };
}
const sent = ({ unsent: _, before: __, agreed: _____, outdated: ___, notices: ____, ...session }: ShareSession): ShareSession => session;

/** One instance per phone. UI must use read() as a separate shared-plan overlay,
 * never copy it into the personal plan, purchase ledger or verified download cache.
 * `verifiedOwnerPlan` must come from the purchase coordinator's verified event,
 * never an SDK entitlement or an invite. This module creates no purchase grants.
 * A foreground coordinator calls sync() (sharingLifecycle); `onEdit` asks it to do so soon.
 */
export function sharingSession(storage: DateStorage, client: Client, actor: string, verifiedOwnerPlan: () => Promise<VerifiedOwner | null>, now = Date.now, onEdit: () => void = () => {}) {
  let queue: Promise<unknown> = Promise.resolve();
  const save = async (value: ShareSession | null) => { await storage.setItem(SHARE_SESSION_KEY, value ? JSON.stringify(value) : 'null'); };
  /** This phone's clock, corrected to the server's. */
  const stamp = (session: ShareSession) => now() + (session.skew ?? 0);
  /** Before the partner's copy goes: the tasks they wrote go back to their own checklist. */
  async function release(session: ShareSession) {
    if (session.role !== 'joined') return;
    await keepOwnTasks(storage, session.plan, actor);
    await storage.setItem(SHARE_ENDED_KEY, '1');
  }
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
  interface PendingStop { link: ShareLink; secret: string; role?: ShareSession['role'] }
  async function pendingStops(): Promise<PendingStop[] | null> {
    try {
      const raw = (await storage.getItem(PENDING_STOP_KEY)) ?? '[]';
      const { stops, whole } = readStops(raw);
      // A damaged queue never blocks Stop or Leave for good: the original is set aside first, then
      // only the readable rows stay queued.
      if (!whole) { await setAside(raw); await keepStops(stops); }
      return stops;
    } catch { return null; }
  }
  function readStops(raw: string): { stops: PendingStop[]; whole: boolean } {
    let value: unknown;
    try { value = JSON.parse(raw); } catch { return { stops: [], whole: false }; }
    if (!Array.isArray(value)) return { stops: [], whole: false };
    const stops: PendingStop[] = [];
    let whole = true;
    for (const row of value) {
      try {
        const item = record(row);
        const link = record(item.link);
        const { secret, role } = item;
        if (typeof secret !== 'string' || !/^[a-f0-9]{64}$/.test(secret)) throw Error();
        stops.push({ link: validateLink({ id: String(link.id), key: String(link.key) }), secret,
          role: role === 'owner' || role === 'joined' ? role : undefined });
      } catch { whole = false; }
    }
    return { stops, whole };
  }
  async function setAside(raw: string): Promise<void> {
    const kept = await storage.getItem(UNREADABLE_STOPS_KEY);
    let held: unknown[] = [];
    if (kept !== null) {
      try {
        const { raws } = record(JSON.parse(kept));
        held = Array.isArray(raws) ? raws : [kept];
      } catch { held = [kept]; }
    }
    await storage.setItem(UNREADABLE_STOPS_KEY,
      JSON.stringify({ at: now(), raws: held.includes(raw) ? held : [...held, raw] }));
  }
  /** A share nobody renews is deleted by the server within one share life, and a phone that pressed
   * Stop no longer renews it. Until then a set-aside change still counts as unconfirmed. */
  async function unreadStop(): Promise<boolean> {
    try {
      const kept = await storage.getItem(UNREADABLE_STOPS_KEY);
      if (kept === null) return false;
      const { at } = record(JSON.parse(kept));
      return typeof at !== 'number' || now() - at < SHARE_LIFE_MS;
    } catch { return true; }
  }
  const keepStops = (stops: PendingStop[]) => storage.setItem(PENDING_STOP_KEY, JSON.stringify(stops));
  /** True when the server has confirmed every share this phone ended. */
  async function flush(): Promise<boolean> {
    const stops = await pendingStops();
    if (stops === null) return false;
    if (!stops.length) return !(await unreadStop());
    const left: PendingStop[] = [];
    for (const stop of stops) {
      try { await client.remove(stop.link, stop.secret); }
      catch (error) { if (!(error instanceof ShareMissing)) left.push(stop); }
    }
    await keepStops(left);
    return !left.length && !(await unreadStop());
  }
  /** Written down first, then the shared plan is dropped, then the server is told: nothing in between can lose it. */
  async function end(session: ShareSession): Promise<boolean> {
    const stops = await pendingStops();
    if (stops === null) throw new SharingNotice('Could not read pending sharing changes. Try again.');
    await keepStops([...stops, { link: session.link, secret: session.secret, role: session.role }]);
    await release(session);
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
    const { link, secret } = await client.create(wire(plan), owner.buyer, { replace, event: owner.event });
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
        const skew = latest.serverAt === undefined ? local.skew : latest.serverAt - now();
        const about = { ...(local.role === 'owner' && latest.partner ? { partner: latest.partner } : {}), ...(local.role === 'owner' && latest.joinedAt ? { partnerJoinedAt: latest.joinedAt } : {}),
          ...(latest.expiresAt ? { expiresAt: latest.expiresAt } : {}), ...(skew === undefined ? {} : { skew }) };
        let plan = local.plan, added: PlanNotice[] = [], unchanged = latest.plaintext === null && !local.unsent?.length;
        if (latest.plaintext !== null) {
          const remote = readWire(latest.plaintext);
          if (remote === 'newer') {
            // Nothing is taken or written; the revision is left behind so an updated app reads it in full.
            const held: ShareSession = { ...local, ...about, outdated: true, syncedAt: now() };
            await save(held);
            return held;
          }
          if (remote.event.id !== local.plan.event.id) throw new SharingNotice(SHARE_UNAVAILABLE);
          const serverNow = now() + (skew ?? 0);
          const merged = mergePlans(local.plan, remote, { role: local.role, actor, serverNow, before: local.before ?? {}, agreed: local.agreed ?? {} });
          plan = sharedPlan(merged.plan, true);
          added = merged.notices;
          unchanged = canonical(plan) === canonical(remote);
        }
        let revision = latest.revision;
        if (!unchanged) {
          try { revision = await client.write(local.link, local.secret, wire(plan), latest.revision); }
          // Someone saved in between: read their copy in full and merge again.
          catch (error) { if (error instanceof ShareConflict) { held = undefined; continue; } throw error; }
        }
        const notices = keepNotices(local.notices ?? [], added, now() + (skew ?? 0));
        const next: ShareSession = { ...sent(local), ...about, plan, revision, syncedAt: now(), ...(notices.length ? { notices } : {}) };
        await save(next);
        return next;
      }
      throw new SharingNotice('Your ticks are saved on this phone. Try syncing again.');
    } catch (error) {
      if (error instanceof ShareMissing && local.role === 'joined') { await release(local); await save(null); return null; }
      if (error instanceof ShareMissing) throw new SharingNotice(OWNER_SHARE_ENDED);
      // No access is revoked for an outage or timeout; pending ticks stay local.
      throw error;
    }
  }
  return {
    /** This phone's number, to tell its own changes from the other phone's. */
    actor,
    read: current,
    drain: () => serial(current),
    /** Retries any Stop or Leave the server has not confirmed. True when none is left. */
    flushStops: () => serial(flush),
    stopPending: () => serial(async () => (await pendingStops())?.length !== 0),
    pendingEndNote: () => serial(async () => {
      const stops = await pendingStops();
      if (stops !== null && await unreadStop()) return UNREADABLE_STOP_NOTE;
      if (stops?.length === 0) return null;
      if (stops?.every(stop => stop.role === 'owner')) return STOP_PENDING_NOTE;
      if (stops?.every(stop => stop.role === 'joined')) {
        return 'You left the plan on this phone. The server has not confirmed that yet.';
      }
      // No role, mixed roles or a queue that cannot be read: any of them may be an unfinished Stop.
      return 'Sharing is stopped on this phone, but the server has not confirmed it yet. Until it does, your partner can still see the shared plan.';
    }),
    /** True while a set-aside change could not be read, so no retry can confirm it. */
    stopUnreadable: () => serial(unreadStop),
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
      // A new link would write this app's older copy over a newer one.
      if (session.outdated) throw new SharingNotice(UPDATE_APP);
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
      const remote = readWire(latest.plaintext);
      // The secret stays: after updating, the same link finishes the join.
      if (remote === 'newer') throw new SharingNotice(UPDATE_APP);
      const plan: SharedPlan = { ...remote, joined: true };
      await save({ version: 1, role: 'joined', link, secret, plan, revision: latest.revision, syncedAt: now(), unsent: ['join'], ...(latest.serverAt === undefined ? {} : { skew: latest.serverAt - now() }) });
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
      // Only a task on this plan can be ticked. A stored tick for any other key is kept, but never made here.
      const onPlan = session.plan.list.tasks.some(t => taskKey(t.window, t.text) === key)
        || Object.entries(session.plan.custom ?? {}).some(([id, row]) => !!row.value && ownTaskKey(id) === key);
      if (!onPlan) throw new SharingNotice(SHARE_UNAVAILABLE);
      const plan = sharedPlan({ ...session.plan, ticks: stampTick(session.plan.ticks, key, done, actor, stamp(session)) }, true);
      await save(edited(session, plan, [key]));
      onEdit();
      return plan;
    }),
    updateOwnerEvent: (event: SharedEvent) => serial(async () => {
      const session = await requireSession();
      if (session.role !== 'owner' || event.id !== session.plan.event.id) throw new SharingNotice(SHARE_UNAVAILABLE);
      const plan = sharedPlan({ ...session.plan, event }, true);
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
          custom[id] = { ...(custom[id] ?? { by: actor }), value, actor, at: Math.max(stamp(session), (custom[id]?.at ?? -1) + 1) };
          changed.push(ownTaskKey(id));
        }
      }
      let ticks = session.plan.ticks;
      for (const key of new Set([...Object.keys(before.done), ...Object.keys(after.done)]))
        if (!!before.done[key] !== !!after.done[key]) { ticks = stampTick(ticks, key, !!after.done[key], actor, stamp(session)); changed.push(key); }
      const plan = sharedPlan({ ...session.plan, custom, ticks }, true);
      await save(edited(session, plan, changed));
      if (changed.length) onEdit();
      return sharedProgress(plan);
    }),
    sync: () => serial(synchronize),
    /** Puts back what the other phone replaced, as a new change of this phone's. */
    undo: (noticeId: string) => serial(async () => {
      const session = await requireSession();
      const found = session.notices?.find(n => n.id === noticeId);
      if (!found) return;
      let { ticks, custom } = session.plan;
      const changed: string[] = [];
      if (found.kind === 'tick') { ticks = stampTick(ticks, found.key, found.done, actor, stamp(session)); changed.push(found.key); }
      else if (found.kind !== 'date') {
        const row = custom?.[found.taskId], key = ownTaskKey(found.taskId);
        custom = { ...custom, [found.taskId]: { ...(row ?? { by: actor }), value: found.kind === 'edited' && found.back ? null : found.task, actor, at: Math.max(stamp(session), (row?.at ?? -1) + 1) } };
        changed.push(key);
        if (found.kind === 'removed' && found.done) ticks = stampTick(ticks, key, true, actor, stamp(session));
      }
      const next = edited(session, sharedPlan({ ...session.plan, ticks, ...(custom ? { custom } : {}) }, true), changed);
      await save({ ...next, notices: session.notices!.filter(n => n.id !== noticeId) });
      if (changed.length) onEdit();
    }),
    dismiss: (noticeId: string) => serial(async () => {
      const session = await requireSession();
      await save({ ...session, notices: (session.notices ?? []).filter(n => n.id !== noticeId) });
    }),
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
      // What she ticked and wrote goes to the shared plan first, when it can. Leaving never waits on that.
      if (session.unsent?.length) await synchronize().catch(() => {});
      const latest = await current();
      return latest ? end(latest) : true;
    }),
  };
}
