// What the two phones say to each other's owners. Pure, so every sentence can be tested without a screen.
import { plainDate } from '@core/dated-plan';
import { taskKey } from '@core/plan-progress';
import { ownTaskKey } from '../planTasks';
import { UPDATE_APP, type PlanNotice } from './merge';
import type { SharedPlan, ShareSession } from './session';

export const ENDED_NOTE = 'Sharing has ended. Your own checklist is back, with the tasks you wrote.';

const DAY = 86400000;
const clock = (at: number) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?(AM|PM)$/, m => ` ${m.trim().toLowerCase()}`);
const weekday = (at: number) => new Date(at).toLocaleDateString('en-US', { weekday: 'short' });
const dayMonth = (at: number) => { const d = new Date(at); return `${d.getDate()} ${d.toLocaleDateString('en-US', { month: 'short' })}`; };

/** "Tue 4:10 pm" while the weekday can only mean one day, then "22 Dec, 4:10 pm". */
export const whenWords = (at: number, now: number) => now - at < 6 * DAY ? `${weekday(at)} ${clock(at)}` : `${dayMonth(at)}, ${clock(at)}`;

/** The line under a task the other phone ticked or un-ticked. Nothing when the row no longer matches it. */
export function tickedLine(session: ShareSession, actor: string, key: string, done: boolean, now: number): string | null {
  const tick = session.plan.ticks[key];
  if (!tick || tick.actor === actor || tick.done !== done) return null;
  return `${tick.done ? 'Ticked' : 'Unticked'} by your partner, ${whenWords(tick.at, now)}`;
}

export function taskLabel(plan: SharedPlan, key: string): string {
  return plan.list.tasks.find(t => taskKey(t.window, t.text) === key)?.text
    ?? Object.entries(plan.custom ?? {}).find(([id]) => ownTaskKey(id) === key)?.[1].value?.text
    ?? 'a task';
}

/** `undo` is the button that puts back what was replaced; a notice without one can only be put away. */
export function noticeWords(notice: PlanNotice, plan: SharedPlan): { text: string; undo?: string } | null {
  switch (notice.kind) {
    case 'removed': return { text: `Your partner removed “${notice.task.text}”.`, undo: 'Undo' };
    case 'edited': return { text: `Your partner changed this too. The other version: “${notice.task.text}”.`, undo: 'Use that version' };
    case 'tick': {
      const current = !!plan.ticks[notice.key]?.done;
      // Someone has since set it back: there is nothing left to undo.
      if (current === notice.done) return null;
      return { text: `Your partner changed “${taskLabel(plan, notice.key)}” too. It is now ${current ? 'ticked' : 'not ticked'}.`, undo: 'Undo' };
    }
    case 'date': return { text: `Date changed to ${plainDate(notice.date)} by the phone that shares this plan.` };
  }
}

export const joinedLine = (joinedAt: number | undefined) => joinedAt
  ? `Your partner joined ${weekday(joinedAt)} ${dayMonth(joinedAt)}, ${clock(joinedAt)}.`
  : 'Your partner joined.';

/** `failed` is true while the last sync did not get through: then nothing says "Up to date". */
export function statusLine(session: ShareSession, failed: boolean, now: number): string {
  if (session.outdated) return UPDATE_APP;
  const waiting = (session.unsent ?? []).filter(key => key !== 'join').length;
  if (waiting && session.role === 'joined') return 'Saved on this phone. Not sent yet.';
  if (waiting) return waiting === 1 ? '1 change waiting to send' : `${waiting} changes waiting to send`;
  return failed ? `Last updated ${whenWords(session.syncedAt, now)}` : 'Up to date';
}
