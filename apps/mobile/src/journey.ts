// The free journey on the phone (docs/APP_PLAN.md, pattern (j)): she says what her wedding
// should feel like, the website's free endpoint describes it (free AI models only, three
// answers a day, the fixed-list answer otherwise; lib/wedding-read.ts), she keeps what she
// loves, and each kept row becomes her own task marked "Your pick" in the window that job
// is usually done. No model, key or email is on the phone.
import { addCustomTask, taskKey, type PlanProgress } from '@core/plan-progress';
import { PLAN_WINDOWS, placePicks } from '@core/dated-plan';
import { keptColours, pickable, togglePick, type JourneyPick } from '@core/journey-picks';
import type { WeddingRead } from '@core/wedding-read-shared';
import { cleanAnswers, fixedRead, withColours } from '@core/fixed-read';
import { ownTaskKey } from './planTasks';
import { TRADITION_PREVIEWS, addTraditionExample, hasTraditionPack } from './traditionPacks';
import type { DateStorage } from './weddingDate';

export { SEASONS, SETTINGS, MOODS, LOVES, BUDGETS, TRADITIONS, WEDDING_COLOURS, COLOURS_NOT_SURE, colourView, toggleColour, toggleTradition, traditionList, seasonFromDate } from '@core/wedding-read-shared';
import { seasonFromDate, traditionList } from '@core/wedding-read-shared';
export { placePicks };
export { keptColours, pickable, togglePick };
export type { JourneyPick, WeddingRead };

import { SERVER_ORIGIN as ORIGIN } from './server';
export const JOURNEY_STORE_KEY = 'dw.journey.v1';
/** Her own tasks made from a pick carry this id prefix, so the plan can mark them "Your pick". */
export const PICK_PREFIX = 'pick-';
export const EMPTY_ANSWERS: JourneyAnswers = { path: 'dk', wish: '', colours: [], season: '', setting: '', moods: [], where: '', guests: '', budget: '', tradition: '', venueBooked: false, dateSet: false };
export const isPick = (id: string | undefined) => !!id && id.startsWith(PICK_PREFIX);

export interface JourneyAnswers {
  path: 'idea' | 'dk'; wish: string; /** Colours she already loves (WEDDING_COLOURS names); empty = not sure yet. */ colours: string[]; season: string; setting: string; moods: string[];
  where: string; guests: string; budget: string; tradition: string; venueBooked: boolean; dateSet: boolean;
}
/** A photo as it is sent: what she loves in it and the colours read on the phone. The
 * photo itself never leaves the phone. */
export interface SentPhoto { loves: string[]; colours: string[] }
export type ReadReason = 'ai' | 'visitor_limit' | 'daily_ceiling' | 'off' | 'no_model' | 'checks_failed' | 'no_consent';
export type ReadReply =
  | { ok: true; read: WeddingRead; reason: ReadReason; remaining: number | null; limit: number;
      /** Set when this is the phone's fixed-list answer: the website's answer if it arrives later, else null. */
      late?: Promise<ReadReply | null> }
  | { ok: false; message: string };
type Transport = (url: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'json'>>;

/** What the label under her answer says: who wrote it, honestly. */
export function readLabel(by: WeddingRead['by'], reason: ReadReason): string {
  if (by === 'ai') return 'Written by an AI planner, not a person. Check anything that matters with your vendors. Our checks try to keep businesses, prices and availability out of it.';
  if (reason === 'no_consent') return 'You chose not to send your answers to AI, so this comes from our fixed lists, without AI.';
  return reason === 'visitor_limit'
    ? 'You have used today’s three AI answers, so this one comes from our fixed lists, without AI. More tomorrow.'
    : 'The free AI planner could not answer just now, so this comes from our fixed lists, without AI.';
}

const isRead = (v: unknown): v is WeddingRead => {
  const r = v as WeddingRead;
  return !!r && typeof r === 'object' && typeof r.headline === 'string' && typeof r.read === 'string'
    && [r.directions, r.colours, r.venueTypes, r.ideas, r.details, r.ask].every(Array.isArray);
};

/** The daily allowance is never shown as a counter. Only when she is about to run out does
 * one plain line say what changing her answers will do (first-time test, 14 Nov 2026). */
export function quotaNote(remaining: number | null): string | null {
  if (remaining === null || remaining > 1) return null;
  return remaining === 1
    ? 'You can change your answers once more today and get a new AI description.'
    : 'You have used today’s free AI descriptions. If you change your answers now, the new one comes from our fixed lists, without AI. More tomorrow.';
}

/** What she sees when the planner cannot be reached: no talk of photos or ticks she never saw. */
export const READ_FAILED = 'Couldn’t reach the planner. Try again, or tap “Just give me my plan” below.';

/** What step 1 sends: with a date, the season is worked out from it (never a season she
 * guessed first), and the date counts as set. Without one, her season chip stands. */
export function answersToSend(a: JourneyAnswers, date: string): JourneyAnswers {
  const season = seasonFromDate(date);
  return season ? { ...a, season, dateSet: true } : { ...a, dateSet: false };
}

/** How long step 2 waits for the website before it opens from our fixed lists instead. With
 * the AI box off the website answers from fixed lists in under a second; with it on, a free
 * model may take longer. A late answer still replaces the fixed one (see `late`). */
export const READ_WAIT_MS = 5000;
export const AI_READ_WAIT_MS = 12000;

/** The fixed-list answer the website would give, built on the phone: no network, never fails
 * (lib/fixed-read.ts, the same code the website runs). */
export function phoneFixedRead(body: unknown): WeddingRead {
  const a = cleanAnswers(body);
  return withColours(fixedRead(a), a);
}

/** Asks the website for her wedding page. The preview marks its calls as tests so they never count.
 *  Retries once on a transient network/TLS transport error (cold iOS TLS handshake drops). Step 2
 *  never depends on the network: when the website fails, or has not answered within READ_WAIT_MS
 *  (AI_READ_WAIT_MS with the AI box ticked), the reply is the fixed-list answer built on the phone,
 *  and `late` resolves with the website's answer if it arrives after that (null if it never does). */
export function weddingReadClient(preview: boolean, send: Transport = fetch, { retryDelayMs = 300, waitMs, giveUpMs = 45000 }: { retryDelayMs?: number; waitMs?: number; giveUpMs?: number } = {}) {
  let current: AbortController | null = null;
  return {
    /** consent: her tick on step 1. Without it the website answers from fixed lists and calls no AI model (Apple 5.1.2(i)). */
    async request(a: JourneyAnswers, photos: SentPhoto[] = [], consent = false): Promise<ReadReply> {
      if (a.path === 'idea' && a.wish.trim().length < 3 && !photos.length) return { ok: false, message: 'Say it in a few words, add a photo, or tap “I don’t know yet”.' };
      // A new ask replaces an older one still in flight: its answer is never applied.
      current?.abort();
      const controller = new AbortController();
      current = controller;
      const headers = { 'Content-Type': 'application/json', ...(preview ? { 'x-dw-test': '1' } : {}) };
      const body = {
        consent: consent === true, path: a.path, wish: a.path === 'idea' ? a.wish : '', colours: a.colours, season: a.season, setting: a.setting, moods: a.moods,
        photos: photos.slice(0, 3).map(p => ({ loves: p.loves, colours: p.colours })),
        facts: { where: a.where, guests: a.guests, budget: a.budget, tradition: a.tradition, venueBooked: a.venueBooked, dateSet: a.dateSet },
      };
      const payload = JSON.stringify(body);
      const attempt = async () => {
        const timer = setTimeout(() => controller.abort(), giveUpMs);
        try {
          return await send(ORIGIN + '/api/wedding-read', { method: 'POST', signal: controller.signal, headers, body: payload });
        } finally { clearTimeout(timer); }
      };
      const fromWebsite = (async (): Promise<ReadReply | null> => {
        try {
          let res: Pick<Response, 'ok' | 'json'>;
          try {
            res = await attempt();
          } catch {
            if (controller.signal.aborted) return null;
            if (retryDelayMs > 0) await new Promise(resolve => setTimeout(resolve, retryDelayMs));
            res = await attempt();
          }
          const reply = await res.json() as Record<string, unknown>;
          if (!res.ok || reply?.ok !== true || !isRead(reply.read) || controller.signal.aborted) return null;
          return { ok: true, read: reply.read, reason: (reply.reason as ReadReason) ?? 'no_model',
            remaining: typeof reply.remaining === 'number' ? reply.remaining : null, limit: typeof reply.limit === 'number' ? reply.limit : 3 };
        } catch { return null; }
        finally { if (current === controller) current = null; }
      })();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const waited = new Promise<'slow'>(resolve => { timer = setTimeout(() => resolve('slow'), waitMs ?? (consent ? AI_READ_WAIT_MS : READ_WAIT_MS)); });
      const first = await Promise.race([fromWebsite, waited]);
      clearTimeout(timer);
      if (first && first !== 'slow') return first;
      // Failed or slow: her page from our fixed lists, honestly labelled, and the website's
      // answer later only if it was still on its way.
      return { ok: true, read: phoneFixedRead(body), reason: consent ? 'no_model' : 'no_consent', remaining: null, limit: 3,
        late: first === 'slow' ? fromWebsite : Promise.resolve(null) };
    },
  };
}

/** Whether the website's late answer may replace step 2: only while the fixed-list page it
 * would replace is still the one shown and she has kept nothing from it. */
export function lateReplaces(shown: object, current: object | null, kept: number): boolean {
  return current === shown && kept === 0;
}

const VENUE_TASK = PLAN_WINDOWS.flatMap(w => w.tasks.map(t => ({ windowId: w.id, text: t }))).find(t => /^Book the venue\b/.test(t.text));

const slug = (key: string) => key.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

/** Her kept rows become her own tasks. Asking again replaces the picks she has not ticked;
 * a ticked pick stays. A booked venue ticks "Book the venue", because it is done. */
export function applyPicks(progress: PlanProgress, picks: JourneyPick[], venueBooked: boolean, now: string): PlanProgress {
  const windows = new Set(PLAN_WINDOWS.map(w => w.id));
  const keep = progress.custom.filter(t => !isPick(t.id) || progress.done[ownTaskKey(t.id)]);
  let next: PlanProgress = { done: { ...progress.done }, custom: keep };
  for (const p of picks) {
    const id = PICK_PREFIX + slug(p.key);
    if (!windows.has(p.windowId) || next.custom.some(t => t.id === id)) continue;
    next = addCustomTask(next, p.windowId, p.text, id);
  }
  if (venueBooked && VENUE_TASK) {
    const key = taskKey(VENUE_TASK.windowId, VENUE_TASK.text);
    if (!next.done[key]) next = { ...next, done: { ...next.done, [key]: now } };
  }
  return next;
}

/** A photo's saved copy: its file name and what was read from it, never the picture itself. */
export interface KeptPhoto { id: string; file: string; width: number; height: number; colours: string[]; loves: string[] }

export interface SavedJourney { answers: JourneyAnswers; read: WeddingRead | null; reason: ReadReason; picks: JourneyPick[];
  photos?: KeptPhoto[];
  /** A date picked on the screen but not yet kept in the plan, and the plan's date at that moment. */
  date?: { picked: string; over: string | null } }

/** What she said and her page stay on this phone, so coming back shows them. Junk reads as nothing. */
export function journeyStore(storage: DateStorage) {
  return {
    async read(): Promise<SavedJourney | null> {
      try {
        const v = JSON.parse(await storage.getItem(JOURNEY_STORE_KEY) ?? 'null') as SavedJourney | null;
        if (!v || typeof v !== 'object' || !v.answers || typeof v.answers !== 'object') return null;
        return { answers: { ...EMPTY_ANSWERS, ...v.answers, colours: Array.isArray(v.answers.colours) ? v.answers.colours : [] }, read: isRead(v.read) ? v.read : null, reason: v.reason ?? 'no_model', picks: Array.isArray(v.picks) ? v.picks : [], photos: Array.isArray(v.photos) ? v.photos.filter(p => typeof p?.file === 'string' && Array.isArray(p.colours) && Array.isArray(p.loves)) : [], date: typeof v.date?.picked === 'string' ? v.date : undefined };
      } catch { return null; }
    },
    save: (j: SavedJourney) => storage.setItem(JOURNEY_STORE_KEY, JSON.stringify(j)),
  };
}

/** The tradition pack her step-1 answer names (the journey's list uses the packs' own names). */
export function traditionPackFor(tradition: string | undefined) {
  return TRADITION_PREVIEWS.find(p => p.name === tradition) ?? null;
}
/** Each tradition picked in step 1 opens that pack's free example in her plan, once. */
export function applyTradition(progress: PlanProgress, tradition: string | undefined): PlanProgress {
  return traditionList(tradition).reduce((next, name) => {
    const pack = traditionPackFor(name);
    return pack && !hasTraditionPack(next, pack.id) ? addTraditionExample(next, pack.id) : next;
  }, progress);
}
