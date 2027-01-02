import { buildDatedPlan } from '@core/dated-plan';
import { buildIcs } from '@core/plan-ics';
import type { PlanProgress } from '@core/plan-progress';
import { catchUpRows, taskRows } from './planTasks';

export function calendarFile(date: string | null, progress: PlanProgress, now = new Date()): string {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const rows = taskRows(progress);
  const plan = buildDatedPlan(date ?? '', today);
  // Silent here: reminders are what the full plan adds in the app (owner, 10 Nov 2026), and she would get two.
  const result = buildIcs(plan, date ?? '',
    id => id === 'catch-up' ? catchUpRows(progress, plan).map(row => row.text) : rows.filter(row => row.windowId === id && !row.doneAt).map(row => row.text),
    now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z'), false);
  if (!result) throw new Error('Set a future wedding date to save your calendar file.');
  return result;
}
