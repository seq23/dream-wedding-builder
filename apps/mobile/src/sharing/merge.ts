import type { SharedCustom, SharedPlan } from './session';
import { ownTaskKey } from '../planTasks';
import { mergeTicks, type SharedTick, type SharedTicks } from './ticks';

/** The shape of the shared document. A phone that meets a higher number changes nothing until it is updated. */
export const PLAN_VERSION = 1;
export const UPDATE_APP = 'Update the app to keep planning together.';
/** A stamp further ahead of the server's clock than this is a wrong clock, not a later action. */
export const AHEAD_LIMIT_MS = 5 * 60000;
/** How long what the other phone replaced can still be put back. */
export const NOTICE_KEPT_MS = 30 * 86400000;

/** Something the other phone changed that this one might want back. It never leaves this phone. */
export type PlanNotice =
  | { id: string; kind: 'removed'; at: number; taskId: string; task: NonNullable<SharedCustom['value']>; done: boolean }
  /** `task` is the version that can be put back. `both`: each phone changed it, so neither saw the other's.
   * `to`, for a change of the partner's alone, is what they made it.
   * `back`: this phone removed it and the partner's later change returned it, so undoing removes it again. */
  | { id: string; kind: 'edited'; at: number; taskId: string; task: NonNullable<SharedCustom['value']>; both?: boolean; to?: NonNullable<SharedCustom['value']>; back?: boolean }
  | { id: string; kind: 'tick'; at: number; key: string; done: boolean }
  | { id: string; kind: 'date'; at: number; date: string };

/** Equal documents whatever order their keys are in, so two phones never rewrite each other's copy for nothing. */
export const canonical = (value: unknown) => JSON.stringify(value, (_, v) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
export const sameTask = (a: SharedCustom['value'] | undefined, b: SharedCustom['value'] | undefined) => canonical(a ?? null) === canonical(b ?? null);

const pullBack = <T extends { at: number }>(rows: Record<string, T>, serverNow: number): Record<string, T> => {
  const result: Record<string, T> = Object.create(null);
  for (const [id, row] of Object.entries(rows)) result[id] = row.at > serverNow + AHEAD_LIMIT_MS ? { ...row, at: serverNow } : row;
  return result;
};
function later(row: SharedCustom, old: SharedCustom) {
  if (row.at !== old.at) return row.at > old.at;
  if (row.actor !== old.actor) return row.actor > old.actor;
  return JSON.stringify(row.value) > JSON.stringify(old.value);
}
function mergeCustom(mine: Record<string, SharedCustom>, theirs: Record<string, SharedCustom>) {
  const result: Record<string, SharedCustom> = Object.assign(Object.create(null), mine);
  for (const [id, row] of Object.entries(theirs)) if (!result[id] || later(row, result[id])) result[id] = row;
  return result;
}

export interface MergeContext {
  role: 'owner' | 'joined';
  actor: string;
  /** The server's clock as this merge happens. */
  serverNow: number;
  /** For each tick changed here and not yet sent: what it was before. */
  before: Record<string, SharedTick | null>;
  /** For each own task reworded, moved or removed here and not yet sent: the row as last agreed. */
  agreed?: Record<string, SharedCustom | null>;
}

/** Per item the later action wins. Un-ticks and removals are markers, so nothing comes back by itself.
 * The inviting phone alone sets the event and the list. Fields this version does not know are carried. */
export function mergePlans(mine: SharedPlan, theirs: SharedPlan, context: MergeContext): { plan: SharedPlan; notices: PlanNotice[] } {
  const { role, actor, serverNow, before, agreed = {} } = context;
  const myTicks: SharedTicks = pullBack(mine.ticks, serverNow), theirTicks: SharedTicks = pullBack(theirs.ticks, serverNow);
  const ticks = mergeTicks(myTicks, theirTicks);
  const myCustom = pullBack(mine.custom ?? {}, serverNow), theirCustom = pullBack(theirs.custom ?? {}, serverNow);
  const custom = mergeCustom(myCustom, theirCustom);
  const base: SharedPlan = role === 'owner' ? { ...theirs, ...mine, event: { ...theirs.event, ...mine.event } } : { ...mine, ...theirs };
  const notices: PlanNotice[] = [];
  // Typed words are never lost: the version that did not win can be put back.
  for (const [id, other] of Object.entries(theirCustom)) {
    const held = myCustom[id]?.value;
    if (held === undefined || other.actor === actor || sameTask(other.value, held)) continue;
    const mineChanged = Object.hasOwn(agreed, id), was = agreed[id];
    // Only this phone changed it: their copy is the old one, and they have done nothing to tell.
    if (mineChanged && was && sameTask(theirs.custom![id]!.value, was.value)) continue;
    const about = { id: `task:${id}`, at: serverNow, taskId: id };
    if (custom[id] === other) {
      if (held && other.value) notices.push({ ...about, kind: 'edited', task: held, ...(mineChanged ? { both: true } : { to: other.value }) });
      else if (held) notices.push({ ...about, kind: 'removed', task: held, done: !!myTicks[ownTaskKey(id)]?.done });
      else if (other.value && myCustom[id]!.actor === actor) notices.push({ ...about, kind: 'edited', task: other.value, back: true });
    } else if (other.value && mineChanged) notices.push({ ...about, kind: 'edited', task: other.value, both: true });
  }
  for (const [key, was] of Object.entries(before)) {
    const own = myTicks[key], other = theirTicks[key];
    // Both phones changed it since they last agreed, to different answers: say so, whoever won.
    if (!own || !other || other.actor === actor || own.done === other.done) continue;
    if (was && was.at === other.at && was.actor === other.actor) continue;
    const lost = ticks[key]!.done === own.done ? other.done : own.done;
    notices.push({ id: `tick:${key}`, kind: 'tick', at: serverNow, key, done: lost });
  }
  if (role === 'joined' && theirs.event.date !== mine.event.date && theirs.event.date) notices.push({ id: 'date', kind: 'date', at: serverNow, date: theirs.event.date });
  const plan: SharedPlan = { ...base, ticks, ...(Object.keys(custom).length ? { custom } : {}), joined: role === 'joined' || mine.joined || theirs.joined };
  return { plan, notices };
}

/** Newest wins per item; anything older than 30 days is let go. */
export function keepNotices(old: PlanNotice[], added: PlanNotice[], now: number): PlanNotice[] {
  const byId = new Map(old.map(notice => [notice.id, notice]));
  for (const notice of added) {
    const was = byId.get(notice.id);
    // The partner changed the same task twice before she looked: keep the version she started with.
    const again = was?.kind === 'edited' && notice.kind === 'edited' && !was.both && !notice.both && sameTask(was.to, notice.task);
    byId.set(notice.id, again ? { ...notice, task: was.task } : notice);
  }
  return [...byId.values()].filter(notice => now - notice.at < NOTICE_KEPT_MS);
}
