// "Add reminders to my calendar": the competitors send reminders only to signed-up
// accounts. This builds a standard .ics file in the browser (nothing is sent
// anywhere): one all-day reminder at the start of each planning window still
// ahead, listing what is not yet ticked, plus the wedding day itself.
import { addDays, isoDay, parseDay, type DatedPlan } from '@/lib/dated-plan';

const compact = (iso: string) => iso.replace(/-/g, '');
const nextDay = (iso: string) => { const d = parseDay(iso)!; const n = addDays(d, 1); return `${n.y}${String(n.m).padStart(2, '0')}${String(n.d).padStart(2, '0')}`; };
/** RFC 5545 text escaping. */
export const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

export function buildIcs(plan: DatedPlan, weddingDate: string, openTasks: (windowId: string, tasks: string[]) => string[], stamp: string, alerts = true): string | null {
  if (plan.state !== 'future') return null;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dream Wedding Builder//Dated plan//EN', 'CALSCALE:GREGORIAN'];
  const event = (uid: string, date: string, summary: string, description: string, alert = false) => lines.push(
    'BEGIN:VEVENT', `UID:${uid}@weddingchecklistpdf.com`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${compact(date)}`, `DTEND;VALUE=DATE:${nextDay(date)}`,
    `SUMMARY:${icsText(summary)}`, `DESCRIPTION:${icsText(description)}`,
    // An all-day event alerts nobody unless it says so: 9 in the morning on a phone. By Microsoft's own spec Outlook
    // rings the afternoon before, and Google may use its own settings, so no page names a time.
    ...(alert ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(summary)}`, 'TRIGGER:PT9H', 'END:VALARM'] : []), 'END:VEVENT');
  for (const [i, w] of plan.windows.entries()) {
    const open = openTasks(w.id, w.tasks);
    // Tasks whose own window has passed ("Book the venue") go in the first reminder, or the file would not hold them all.
    const late = i === 0 ? openTasks('catch-up', plan.catchUp) : [];
    if (!open.length && !late.length) continue;
    // The window she is in starts today, and 9 this morning has usually passed: it rings tomorrow instead.
    const tomorrow = isoDay(addDays(parseDay(w.startsOn)!, 1));
    const date = alerts && w.timing === 'now' && tomorrow < weddingDate ? tomorrow : w.startsOn;
    const list = [...open.map(t => `- ${t}`), ...(late.length ? ['Usually done by now:', ...late.map(t => `- ${t}`)] : [])].join('\n');
    event(`dwb-${weddingDate}-${w.id}`, date, `Wedding plan: ${w.label}`, `${list}\n\nYour plan: https://weddingplannerfree.com/free-wedding-planner#your-date`, alerts);
  }
  event(`dwb-${weddingDate}-day`, weddingDate, 'Our wedding day', 'Enjoy it.');
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
