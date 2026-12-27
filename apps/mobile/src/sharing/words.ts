// What the two phones say to each other's owners. Pure, so every sentence can be tested without a screen.
import { plainDate } from '@core/dated-plan';
import { taskKey } from '@core/plan-progress';
import { ownTaskKey } from '../planTasks';
import { sameTask, UPDATE_APP, type PlanNotice } from './merge';
import { INVITE_MS, OWNER_SHARE_ENDED, type SharedPlan, type ShareSession } from './session';

export const ENDED_NOTE = 'Sharing has ended. Your own checklist is back, with the tasks you wrote.';

// The Two phones screen, state by state. Each line is a promise the sharing code keeps.
export const INVITE_WORDS = { title: 'Plan it together', body: 'Send one link to your partner. It works once, for 7 days. They pay nothing.', see: 'They see: tasks, ticks, your date, who is paid and when.', unseen: 'They don’t see: amounts, contacts, your guest and budget notes.', send: 'Send the link ›' };
export const INVITED_WORDS = { title: 'Your partner invited you', body: 'You’ll see their tasks, ticks, date and who is paid and when, but not the amounts. No account and nothing more to pay.', once: 'The link works once, so join on the phone you will keep using.', join: 'Join this plan', own: 'Your own checklist stays on this phone. You can go back to it.' };
export const TAKEN_WORDS = 'This plan is already shared from another phone.';
export const STOP_CONFIRM = 'Your partner loses this plan the next time they open the app online. You keep everything. Tasks they wrote stay on their phone too.';
export const NEW_LINK_CONFIRM = 'The old link stops working, and a phone that joined with it loses this plan the next time they open the app online. Tasks they wrote stay on their phone.';
export const LEAVE_CONFIRM = 'You go back to your own checklist, with the tasks you wrote here. Your partner keeps the plan.';
/** Said with Stop while the other phone is on a newer app: its latest changes are not here to keep. */
export const STOP_OUTDATED = 'Your partner’s latest changes are not on this phone yet. Update the app first to keep them.';

/** Said beside Leave only while something here has not reached the other phone. */
export function unsentBeforeLeaving(session: ShareSession): string | null {
  const waiting = waitingCount(session);
  return waiting ? `${waiting === 1 ? '1 change has' : `${waiting} changes have`} not been sent yet. ${session.outdated ? 'Update the app before leaving' : 'Leave while online'} so your partner gets ${waiting === 1 ? 'it' : 'them'}.` : null;
}
const waitingCount = (session: ShareSession) => (session.unsent ?? []).filter(key => key !== 'join').length;

/** `lapsed`: the link ran out unused. `gone`: the server's copy has ended. */
export type PhonesState = 'waiting' | 'joined' | 'left' | 'lapsed' | 'gone';
export function phonesState(session: ShareSession, failure: string, now: number): PhonesState {
  if (session.role === 'joined') return 'joined';
  if (failure === OWNER_SHARE_ENDED || (session.expiresAt !== undefined && now + (session.skew ?? 0) > session.expiresAt)) return 'gone';
  if (session.partner === 'left') return 'left';
  if (session.partner === 'joined' || session.plan.joined) return 'joined';
  return now - (session.invitedAt ?? 0) < INVITE_MS ? 'waiting' : 'lapsed';
}

/** True once the server has been asked since the link ran out. Until then a join cannot be ruled out. */
export const lapseChecked = (session: ShareSession) => session.syncedAt - (session.invitedAt ?? 0) >= INVITE_MS;

export function phonesWords(session: ShareSession, state: PhonesState): { title: string; lines: string[] } {
  switch (state) {
    case 'waiting': {
      const until = new Date((session.invitedAt ?? 0) + INVITE_MS).toLocaleDateString('en-US', { day: 'numeric', month: 'long' });
      return { title: 'Nobody has joined yet.', lines: [`Your link works once, until ${until}. Whoever opens it first joins your plan, so send it only to your partner.`] };
    }
    case 'joined': return { title: 'Planning together', lines: session.role === 'owner' ? [joinedLine(session.partnerJoinedAt), 'Not them? Stop sharing.'] : ['You joined your partner’s plan.'] };
    case 'left': return { title: 'Your partner left.', lines: ['What they ticked and added stays on your plan.'] };
    case 'lapsed': return { title: 'This link has expired.', lines: [lapseChecked(session) ? 'Nobody joined. Your plan is all here.' : 'Open this app online to see whether your partner joined. Your plan is all here.'] };
    case 'gone': return { title: 'Sharing has ended.', lines: ['Your plan is all here on this phone. Send a new link to plan together again.'] };
  }
}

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
    case 'edited': {
      const current = plan.custom?.[notice.taskId]?.value ?? null, old = notice.task;
      if (notice.back) return current
        ? { text: `Your partner brought back “${current.text}”, which you removed.`, ...(sameTask(current, old) ? { undo: 'Remove it again' } : {}) }
        : null;
      // Someone has since set it back: there is nothing left to undo.
      if (current && sameTask(current, old)) return null;
      if (notice.both) return { text: `Your partner changed this too${current ? `. It now says “${current.text}”` : ', and it is now removed'}. The other version: “${old.text}”.`, undo: 'Use that version' };
      const to = notice.to ?? current;
      if (!to) return null;
      const text = to.text !== old.text ? `Your partner changed “${old.text}” to “${to.text}”.`
        : to.windowId !== old.windowId ? `Your partner moved “${old.text}” to another part of the plan.` : `Your partner changed “${old.text}”.`;
      // Putting the old one back must never write over something done since.
      return { text, ...(current && sameTask(current, to) ? { undo: 'Undo' } : {}) };
    }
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
  const waiting = waitingCount(session);
  if (waiting && session.role === 'joined') return 'Saved on this phone. Not sent yet.';
  if (waiting) return waiting === 1 ? '1 change waiting to send' : `${waiting} changes waiting to send`;
  return failed ? `Last updated ${whenWords(session.syncedAt, now)}` : 'Up to date';
}
