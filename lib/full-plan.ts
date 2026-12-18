// The full plan a buyer of the Wedding Checklist PDF gets (owner, 10 Nov 2026): every
// task dated from HER wedding date, with wedding week and final payments, built for
// print. Until now the $9 file was an empty workbook she had to date herself.
//
// The task list is NOT in this repository. It is one JSON object in the private R2
// bucket (PRODUCT_RELEASES), read by the Worker for a buyer with an active entitlement.
// Only its counts are public, so every number on the site comes from the list's real
// length and is never typed. If the object is missing or unreadable the buyer still
// gets the zip she always got, and the Worker logs FULL_PLAN_LIST_MISSING.
import { addDays, buildDatedPlan, isoDay, monthsBefore, parseDay } from '@/lib/dated-plan';
import { taskKey, type PlanProgress } from '@/lib/plan-progress';

export const FULL_PLAN_KEY = 'plans/checklist-full-plan-v1.json';
/** Products whose buyers get the dated plan: the checklist, and the suite that contains it. */
export const FULL_PLAN_PRODUCT_IDS = ['checklist-pdf', 'operations-suite'];
export const FULL_PLAN_STOP = 'FULL_PLAN_LIST_MISSING';
export const TRADITION_STOP = 'TRADITION_PACK_MISSING';
/** The seven tradition packs in the private bucket (same ids and keys the app unlock serves). A buyer of the full plan gets all of them. */
export const TRADITION_PACKS = [
  { id: 'catholic', name: 'Catholic' }, { id: 'chinese-tea', name: 'Chinese tea ceremony' }, { id: 'hindu', name: 'Hindu' },
  { id: 'jewish', name: 'Jewish' }, { id: 'mexican', name: 'Mexican' }, { id: 'muslim-nikah', name: 'Muslim nikah' }, { id: 'nigerian', name: 'Nigerian traditional' }
] as const;
export const traditionPackKey = (id: string) => `packs/traditions/${id}-v1.json`;

export interface FullPlanTask { id: string; window: string; text: string; daysBefore: number; owner: string; kind: 'task' | 'payment' }
/** One tradition's steps. Each sits in a planning window (no day count of its own) and cites a public source. */
export interface TraditionTask { id: string; window: string; text: string; source: string }
export interface TraditionPack { id: string; name: string; tasks: TraditionTask[] }
export interface FullPlanList { windows: { id: string; label: string }[]; tasks: FullPlanTask[]; traditions?: TraditionPack[] }
export interface DatedTask extends FullPlanTask { /** ISO yyyy-mm-dd. */ date: string; /** true when the date is already behind today. */ overdue: boolean; /** Set on a tradition step: which tradition it belongs to, and its public source. */ tradition?: { id: string; name: string; source: string } }
export interface DatedSection { id: string; label: string; tasks: DatedTask[] }

/** Returns the list, or null when the object is not a usable list (never a half-read one). */
export function parseFullPlan(raw: unknown): FullPlanList | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as { windows?: unknown; tasks?: unknown };
  if (!Array.isArray(source.windows) || !Array.isArray(source.tasks)) return null;
  const windows = source.windows.filter((w): w is { id: string; label: string } => !!w && typeof w.id === 'string' && typeof w.label === 'string').map(w => ({ id: w.id, label: w.label }));
  const ids = new Set(windows.map(w => w.id));
  const tasks: FullPlanTask[] = [];
  for (const item of source.tasks as Record<string, unknown>[]) {
    if (!item || typeof item.id !== 'string' || typeof item.text !== 'string' || !item.text.trim() || typeof item.window !== 'string' || !ids.has(item.window) || typeof item.daysBefore !== 'number' || !Number.isFinite(item.daysBefore)) return null;
    tasks.push({ id: item.id, window: item.window, text: item.text, daysBefore: Math.round(item.daysBefore), owner: typeof item.owner === 'string' ? item.owner : '', kind: item.kind === 'payment' ? 'payment' : 'task' });
  }
  if (!tasks.length || !windows.length) return null;
  const traditions = parseTraditionPacks((raw as { traditions?: unknown }).traditions, ids);
  return traditions.length ? { windows, tasks, traditions } : { windows, tasks };
}

function httpsSource(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try { const url = new URL(value); return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password; } catch { return false; }
}

/** One pack, or null. A pack with any unusable step is refused whole, never half-shown. The name always comes from our own list, never from the file. */
export function parseTraditionPack(raw: unknown, windowIds: ReadonlySet<string>): TraditionPack | null {
  if (!raw || typeof raw !== 'object') return null;
  const pack = raw as Record<string, unknown>;
  const known = TRADITION_PACKS.find(p => p.id === pack.id);
  if (!known || !Array.isArray(pack.tasks) || !pack.tasks.length) return null;
  const seen = new Set<string>();
  const tasks: TraditionTask[] = [];
  for (const value of pack.tasks) {
    if (!value || typeof value !== 'object') return null;
    const t = value as Record<string, unknown>;
    const window = typeof t.window === 'string' ? t.window : t.windowId;
    if (typeof t.id !== 'string' || !/^[a-z0-9-]+$/.test(t.id) || seen.has(t.id) || typeof window !== 'string' || !windowIds.has(window)
      || typeof t.text !== 'string' || !t.text.trim() || !httpsSource(t.source)) return null;
    seen.add(t.id);
    tasks.push({ id: t.id, window, text: t.text.replace(/\s+/g, ' ').trim(), source: t.source });
  }
  return { id: known.id, name: known.name, tasks };
}

/** The usable packs from a list of them, in our fixed order, one per tradition. */
export function parseTraditionPacks(raw: unknown, windowIds: ReadonlySet<string>): TraditionPack[] {
  if (!Array.isArray(raw)) return [];
  const packs = raw.map(item => parseTraditionPack(item, windowIds)).filter((p): p is TraditionPack => !!p);
  return TRADITION_PACKS.map(known => packs.find(p => p.id === known.id)).filter((p): p is TraditionPack => !!p);
}

/** Fresh packs win; a pack the fresh answer lacks (one was briefly missing) is kept from the copy this browser already holds. */
export function mergeTraditions(fresh: TraditionPack[] | undefined, stored: TraditionPack[] | undefined): TraditionPack[] {
  return TRADITION_PACKS.map(known => (fresh ?? []).find(p => p.id === known.id) ?? (stored ?? []).find(p => p.id === known.id)).filter((p): p is TraditionPack => !!p);
}

/** Public counts only: how many tasks the full plan has, in total and per window. */
export function fullPlanCounts(list: FullPlanList) {
  const byWindow: Record<string, number> = {};
  for (const task of list.tasks) byWindow[task.window] = (byWindow[task.window] ?? 0) + 1;
  return { total: list.tasks.length, payments: list.tasks.filter(t => t.kind === 'payment').length, byWindow };
}

/** The ISO day a task falls on: her wedding date minus daysBefore (a negative number is after the wedding). */
export function taskDate(weddingDate: string, daysBefore: number): string | null {
  const wedding = parseDay(weddingDate);
  return wedding ? isoDay(addDays(wedding, -daysBefore)) : null;
}

/** Every task in the list, dated from her wedding date, in date order inside each window. Empty when the date is not a real day. */
export function datedFullPlan(list: FullPlanList, weddingDate: string, today: string): DatedSection[] {
  if (!parseDay(weddingDate)) return [];
  return list.windows.map(window => ({
    id: window.id,
    label: window.label,
    tasks: list.tasks.filter(task => task.window === window.id)
      .map(task => { const date = taskDate(weddingDate, task.daysBefore)!; return { ...task, date, overdue: date < today }; })
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  })).filter(section => section.tasks.length > 0);
}

/** The buyer's displayed and printed plan includes the tasks saved in the free planner. */
export function fullPlanView(list: FullPlanList, weddingDate: string, today: string, progress: PlanProgress, hiddenTraditions: readonly string[] = []) {
  const sections = datedFullPlan(list, weddingDate, today);
  // Use a reference day before every finite window so expired windows keep
  // their original end dates instead of disappearing from the display filter.
  const wedding = parseDay(weddingDate);
  const windows = wedding ? buildDatedPlan(weddingDate, isoDay(monthsBefore(wedding, 12))).windows : [];
  for (const custom of progress.custom) {
    const window = list.windows.find(w => w.id === custom.windowId);
    if (!window) continue;
    let section = sections.find(s => s.id === window.id);
    if (!section) {
      if (!parseDay(weddingDate)) continue;
      section = { ...window, tasks: [] };
      sections.push(section);
    }
    const date = windows.find(w => w.id === window.id)?.endsOn ?? weddingDate;
    section.tasks.push({ id: `custom:${custom.id}`, window: window.id, text: custom.text, daysBefore: 0, owner: '', kind: 'task', date, overdue: date < today });
  }
  // Every tradition's steps join the plan (the buyer can hide the ones that are not hers), dated at the end of the
  // window they sit in, the same way her own added tasks are.
  const shownTraditions = (list.traditions ?? []).filter(pack => !hiddenTraditions.includes(pack.id));
  for (const pack of shownTraditions) {
    for (const step of pack.tasks) {
      const window = list.windows.find(w => w.id === step.window);
      if (!window || !wedding) continue;
      let section = sections.find(s => s.id === window.id);
      if (!section) { section = { ...window, tasks: [] }; sections.push(section); }
      const date = windows.find(w => w.id === window.id)?.endsOn ?? weddingDate;
      section.tasks.push({ id: `tradition:${pack.id}:${step.id}`, window: window.id, text: step.text, daysBefore: 0, owner: '', kind: 'task', date, overdue: date < today, tradition: { id: pack.id, name: pack.name, source: step.source } });
    }
  }
  sections.sort((a, b) => list.windows.findIndex(w => w.id === a.id) - list.windows.findIndex(w => w.id === b.id));
  const traditionSteps = shownTraditions.flatMap(pack => pack.tasks.filter(step => list.windows.some(w => w.id === step.window)).map(step => ({ window: step.window, text: step.text })));
  const tasks = [...list.tasks, ...progress.custom.filter(c => list.windows.some(w => w.id === c.windowId)).map(c => ({ window: c.windowId, text: c.text })), ...traditionSteps];
  return { sections, total: tasks.length, done: tasks.filter(t => progress.done[taskKey(t.window, t.text)]).length };
}

type Bucket = { get(key: string): Promise<{ text(): Promise<string> } | null> };

/** Reads the list from the private bucket. null (and a named stop in the log) when it is missing or unreadable. */
export async function loadFullPlan(bucket: Bucket | undefined | null, where: string): Promise<FullPlanList | null> {
  const stop = (reason: string) => { console.error(JSON.stringify({ event: 'NAMED_STOP', stop: FULL_PLAN_STOP, where, reason, key: FULL_PLAN_KEY, fix: 'Upload the task list JSON to this key in the PRODUCT_RELEASES bucket. Buyers get the zip until then.' })); return null; };
  if (!bucket) return stop('PRODUCT_RELEASES binding is unavailable');
  try {
    const object = await bucket.get(FULL_PLAN_KEY);
    if (!object) return stop('object not found');
    return parseFullPlan(JSON.parse(await object.text())) ?? stop('object is not a valid task list');
  } catch (error) {
    return stop(error instanceof Error ? error.message : String(error));
  }
}

type PackBucket = { get(key: string): Promise<{ text(): Promise<string> } | null> };

/** Reads every tradition pack. A pack that is missing or unusable is a named stop in the log and is left out, never half-read; the plan itself is not held up by it. */
export async function loadTraditionPacks(bucket: PackBucket | undefined | null, where: string, windowIds: ReadonlySet<string>): Promise<{ packs: TraditionPack[]; missing: string[] }> {
  const stop = (id: string, reason: string) => { console.error(JSON.stringify({ event: 'NAMED_STOP', stop: TRADITION_STOP, where, reason, key: traditionPackKey(id), fix: 'Upload this tradition pack JSON to this key in the PRODUCT_RELEASES bucket. Buyers still get the rest of their plan.' })); return null; };
  const results = await Promise.all(TRADITION_PACKS.map(async known => {
    if (!bucket) return stop(known.id, 'PRODUCT_RELEASES binding is unavailable');
    try {
      const object = await bucket.get(traditionPackKey(known.id));
      if (!object) return stop(known.id, 'object not found');
      return parseTraditionPack(JSON.parse(await object.text()), windowIds) ?? stop(known.id, 'object is not a valid tradition pack');
    } catch (error) {
      return stop(known.id, error instanceof Error ? error.message : String(error));
    }
  }));
  return { packs: results.filter((p): p is TraditionPack => !!p), missing: TRADITION_PACKS.filter((_, i) => !results[i]).map(p => p.id) };
}

export interface PaymentMonth { month: string; label: string; payments: DatedTask[] }
/** Phase 4 (18 Dec 2026): the payment tasks of a dated plan, grouped by calendar month in date order. */
export function paymentCalendar(sections: DatedSection[]): PaymentMonth[] {
  const byMonth = new Map<string, DatedTask[]>();
  for (const task of sections.flatMap(s => s.tasks).filter(t => t.kind === 'payment').sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    const month = task.date.slice(0, 7);
    byMonth.set(month, [...(byMonth.get(month) ?? []), task]);
  }
  return [...byMonth].map(([month, payments]) => {
    const [y, m] = month.split('-').map(Number);
    const label = new Date(Date.UTC(y!, m! - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return { month, label, payments };
  });
}
