import { describe, expect, it } from 'vitest';
import { addCustomTask, parseProgress, removeCustomTask, taskKey, tickKey, toggleDone, emptyProgress } from '@/lib/plan-progress';
import { buildIcs, icsText } from '@/lib/plan-ics';
import { buildDatedPlan } from '@/lib/dated-plan';

describe('dated plan progress (no account)', () => {
  it('ticks toggle and survive a round trip; a corrupt blob is an empty start', () => {
    let p = toggleDone(emptyProgress(), taskKey('1-month', 'Pay the balances that fall due'), '2026-11-06T10:00:00Z');
    p = parseProgress(JSON.stringify(p));
    expect(Object.keys(p.done)).toEqual(['1-month::Pay the balances that fall due']);
    expect(toggleDone(p, '1-month::Pay the balances that fall due', 'x').done).toEqual({});
    expect(parseProgress('{bad')).toEqual(emptyProgress());
    expect(parseProgress(JSON.stringify({ done: { a: 1 }, custom: [{ id: 1 }] }))).toEqual(emptyProgress());
  });

  it('a task ticked in its own window stays ticked once that window has passed, and can be unticked', () => {
    const plan = buildDatedPlan('2027-09-04', '2027-01-01');
    const venue = plan.catchUp.find(t => t.startsWith('Book the venue'))!;
    const p = toggleDone(emptyProgress(), taskKey('12-plus', venue), 't');
    const open = plan.catchUp.filter(t => !p.done[tickKey(p, 'catch-up', t)]);
    expect(open).toHaveLength(plan.catchUp.length - 1);
    expect(open).not.toContain(venue);
    expect(toggleDone(p, tickKey(p, 'catch-up', venue), 't').done).toEqual({});
    expect(tickKey(emptyProgress(), 'catch-up', venue)).toBe(taskKey('catch-up', venue));
  });

  it('own tasks are trimmed, capped, and removing one clears its tick', () => {
    let p = addCustomTask(emptyProgress(), '6-months', '   Book the   church  ', 'c1');
    expect(p.custom).toEqual([{ id: 'c1', windowId: '6-months', text: 'Book the church' }]);
    expect(addCustomTask(p, '6-months', '   ', 'c2')).toBe(p);
    expect(addCustomTask(p, '6-months', 'x'.repeat(500), 'c3').custom[1].text).toHaveLength(140);
    p = toggleDone(p, taskKey('6-months', 'Book the church'), 't');
    expect(removeCustomTask(p, 'c1')).toEqual(emptyProgress());
  });
});

describe('calendar reminders', () => {
  it('one all-day reminder per window still ahead with its open tasks, plus the wedding day; ticked tasks are left out', () => {
    const plan = buildDatedPlan('2027-09-18', '2026-11-06');
    const ics = buildIcs(plan, '2027-09-18', (id, tasks) => tasks.filter(t => !(id === 'wedding-week' && t.startsWith('Pack'))), '20261106T100000Z')!;
    expect(ics.split('\r\n')[0]).toBe('BEGIN:VCALENDAR');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(plan.windows.length + 1);
    expect(ics).toContain('DTSTART;VALUE=DATE:20270918');
    expect(ics).toContain('DTEND;VALUE=DATE:20270919');
    expect(ics).toContain(`DTSTART;VALUE=DATE:${plan.windows.find(w => w.id === 'wedding-week')!.startsOn.replace(/-/g, '')}`);
    expect(ics).not.toContain('Pack for the night');
    // Every planning reminder alerts at 9 in the morning; the wedding day itself never buzzes.
    const events = ics.split('BEGIN:VEVENT').slice(1);
    for (const e of events.slice(0, -1)) expect(e).toContain('BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Wedding plan: ');
    expect(ics.match(/TRIGGER:PT9H\r\nEND:VALARM\r\nEND:VEVENT/g)).toHaveLength(plan.windows.length);
    expect(events.at(-1)).not.toContain('VALARM');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('the list she is in rings tomorrow, never this morning, and holds the tasks whose time has passed', () => {
    const plan = buildDatedPlan('2027-09-04', '2027-01-01');
    expect(plan.catchUp.join()).toContain('Book the venue');
    const first = (today: string, wedding = '2027-09-04', alerts = true) => buildIcs(buildDatedPlan(wedding, today), wedding, (id, t) => id === 'catch-up' ? t.slice(1) : t, 's', alerts)!.split('BEGIN:VEVENT')[1];
    const ics = buildIcs(plan, '2027-09-04', (_i, t) => t, 's')!;
    const events = ics.split('BEGIN:VEVENT').slice(1);
    expect(events[0]).toContain('DTSTART;VALUE=DATE:20270102\r\nDTEND;VALUE=DATE:20270103');
    expect(events[1]).toContain(`DTSTART;VALUE=DATE:${plan.windows[1].startsOn.replace(/-/g, '')}`);
    for (const task of plan.catchUp) { expect(events[0]).toContain(icsText(task)); expect(events.slice(1).join('')).not.toContain(icsText(task)); }
    // A ticked one is left out; the evening before the wedding stays on that day, never on the wedding day.
    expect(first('2027-01-01')).not.toContain(icsText(plan.catchUp[0]));
    expect(first('2027-01-01')).toContain(icsText(plan.catchUp[1]));
    expect(first('2027-09-03')).toContain('DTSTART;VALUE=DATE:20270903');
    // The app's free file is silent: reminders are what its full plan adds.
    expect(first('2027-01-01', '2027-09-04', false)).toContain('DTSTART;VALUE=DATE:20270101');
    expect(first('2027-01-01', '2027-09-04', false)).not.toContain('VALARM');
  });

  it('no reminders for a past or missing date', () => {
    expect(buildIcs(buildDatedPlan('2020-01-01', '2026-11-06'), '2020-01-01', (_i, t) => t, 's')).toBeNull();
    expect(buildIcs(buildDatedPlan('', '2026-11-06'), '', (_i, t) => t, 's')).toBeNull();
  });

  it('escapes calendar text', () => {
    expect(icsText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
  });
});
