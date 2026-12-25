// Pinterest daily drip: the pure scheduling half (owner-approved 16 Oct 2026).
//
// data/pinterest/queue.json holds every pin variant with its release date. The
// feed route (lib/pinfeed.ts) calls dueVariants() at request time on the Worker, so
// one new pin appears each day in America/Chicago without a deploy. The weekly
// workflow (.github/workflows/pinterest-drip.yml) runs scripts/pinterest/pin_queue.mjs,
// which uses planRefill() + scheduleVariants() to add and date the next batch when
// fewer than config.refill_threshold unreleased variants remain.
//
// Plain ESM so Node scripts and the Worker import the same functions; the types
// are lib/pinqueue.d.mts (tsconfig has allowJs: false).

export const PIN_TIMEZONE = 'America/Chicago';

/** YYYY-MM-DD of `now` in America/Chicago. */
export function chicagoDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: PIN_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** '/guides/courthouse-wedding-checklist' -> 'guides-courthouse-wedding-checklist' */
export function pageSlug(path) {
  return path.replace(/^\/+|\/+$/g, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'home';
}

/** Her pause (config.paused_from, 23 Dec 2026): a pin dated on or after that day is not
 * released. A value that is not a YYYY-MM-DD date holds every dated pin. */
export function heldByPause(config, releaseDate) {
  const from = config.paused_from;
  if (from === undefined || typeof releaseDate !== 'string') return false;
  return !/^\d{4}-\d{2}-\d{2}$/.test(from) || releaseDate >= from;
}

/** Question pins still allowed today: pages published while the drip was off come out
 * config.pins_per_day a day, never all at once. */
export function questionSlots(queue, today) {
  return Math.max(0, queue.config.pins_per_day - (queue.questions ?? []).filter((q) => q.release_date === today).length);
}

/** Variants released on or before `today`, newest first, at most `max`. */
export function dueVariants(variants, today, max = 50) {
  return variants
    .filter((v) => typeof v.release_date === 'string' && v.release_date <= today)
    .sort((a, b) => (a.release_date === b.release_date ? (a.id < b.id ? 1 : -1) : a.release_date < b.release_date ? 1 : -1))
    .slice(0, max);
}

export function unreleasedCount(variants, today) {
  return variants.filter((v) => !v.release_date || v.release_date > today).length;
}

/** Pins in stock: unreleased variants plus pins drawn and awaiting her approval (queue.pending). */
export function needsRefill(queue, today) {
  return unreleasedCount(queue.variants, today) + (queue.pending?.length ?? 0) < queue.config.refill_threshold;
}

// Spread (the 6 Nov 2026 Pinterest assessment): at most SPREAD.max pins of one page in any
// SPREAD.days consecutive days, and never the same photo twice for one page in that span.
export const SPREAD = { days: 7, max: 2 };

const inWindow = (variants, day) => {
  const from = addDays(day, -(SPREAD.days - 1));
  return variants.filter((v) => v.release_date && v.release_date >= from && v.release_date < day);
};

/**
 * Every spread violation involving a pin dated on or after `fromDay`: for each such pin, the
 * SPREAD.days window ending on its day may hold at most SPREAD.max pins of its page, each
 * with a different photo.
 */
export function spreadViolations(variants, fromDay) {
  const out = [];
  for (const v of variants) {
    if (!v.release_date || v.release_date < fromDay) continue;
    const window = [...inWindow(variants, v.release_date), ...variants.filter((x) => x !== v && x.release_date === v.release_date)].filter((x) => x.path === v.path);
    if (window.length + 1 > SPREAD.max) out.push(`${v.path}: ${window.length + 1} pins in the ${SPREAD.days} days to ${v.release_date} (max ${SPREAD.max})`);
    if (v.art && window.some((x) => x.art && x.art === v.art)) out.push(`${v.path}: photo ${v.art} twice in the ${SPREAD.days} days to ${v.release_date}`);
  }
  return out;
}

/**
 * Give every undated variant a release date: `pins_per_day` a day, starting the day
 * after the latest dated variant (never earlier than `firstDay`), and never the same
 * page on two consecutive days or twice on one day, and never more than SPREAD.max pins of
 * one page (each with another photo) in any SPREAD.days days. Picks the page with the most
 * undated variants left each time, so the tail does not bunch up on one page.
 * Variants that cannot be placed without breaking the rule stay undated (and so
 * unreleased) until the next refill brings other pages. Mutates and returns them.
 */
export function scheduleVariants(variants, { pinsPerDay, firstDay }) {
  if (!Number.isInteger(pinsPerDay) || pinsPerDay < 1) throw new Error(`pins_per_day must be a positive integer, got ${pinsPerDay}`);
  const dated = variants.filter((v) => v.release_date);
  const lastDate = dated.reduce((max, v) => (v.release_date > max ? v.release_date : max), '');
  let day = lastDate && addDays(lastDate, 1) > firstDay ? addDays(lastDate, 1) : firstDay;
  // Pages already on the day before `day` (and on `day` itself, if partly filled).
  let previous = new Set(dated.filter((v) => v.release_date === addDays(day, -1)).map((v) => v.path));
  const pool = variants.filter((v) => !v.release_date).sort((a, b) => a.seq - b.seq || (a.id < b.id ? -1 : 1));
  while (pool.length) {
    const today = new Set();
    for (let slot = 0; slot < pinsPerDay; slot += 1) {
      const remaining = new Map();
      for (const v of pool) remaining.set(v.path, (remaining.get(v.path) ?? 0) + 1);
      const recent = inWindow(variants, day);
      const pick = (path) => {
        const mine = recent.filter((v) => v.path === path);
        if (mine.length >= SPREAD.max) return -1;
        return pool.findIndex((v) => v.path === path && !(v.art && mine.some((m) => m.art === v.art)));
      };
      const candidates = [...remaining.entries()].filter(([path]) => !previous.has(path) && !today.has(path) && pick(path) >= 0);
      if (!candidates.length) break;
      candidates.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
      const path = candidates[0][0];
      const index = pick(path);
      const [variant] = pool.splice(index, 1);
      variant.release_date = day;
      today.add(path);
    }
    // A day that cannot be filled (only pages that ran yesterday, or too few pages, are
    // left) is not dated at all: a short day in the middle of the schedule reads as a
    // stalled drip, and the leftovers wait undated for the next refill's pages.
    if (today.size < pinsPerDay) {
      for (const v of variants) if (v.release_date === day && !dated.includes(v)) { v.release_date = null; pool.push(v); }
      break;
    }
    previous = today;
    day = addDays(day, 1);
  }
  return variants;
}

/**
 * Plan the next batch of variants (copy and design only; images are rendered by
 * scripts/pinterest/pin_queue.mjs). `pages` is [{ path, angles: [...] }] in queue
 * order. Pages with the fewest variants go first, so a page that just joined gets
 * pins before the old ones get more. Each page's next variant takes its next unused
 * angle and the next layout/palette pair, so no two variants of a page share a
 * headline and consecutive ones never share a design.
 */
export function planRefill(queue, pages, count) {
  const { layouts, palettes } = queue.config;
  // Pins awaiting her approval (queue.pending) are part of each page's stock.
  const stock = [...queue.variants, ...(queue.pending ?? [])];
  const byPage = new Map(pages.map((p) => [p.path, stock.filter((v) => v.path === p.path)]));
  const usedHeadlines = new Map(pages.map((p) => [p.path, new Set(byPage.get(p.path).map((v) => headlineKey(v)))]));
  let seq = queue.variants.reduce((max, v) => Math.max(max, v.seq ?? 0), 0);
  const planned = [];
  const exhausted = new Set();
  while (planned.length < count && exhausted.size < pages.length) {
    const order = pages.filter((p) => !exhausted.has(p.path)).sort((a, b) => byPage.get(a.path).length - byPage.get(b.path).length || pages.indexOf(a) - pages.indexOf(b));
    const page = order[0];
    const existing = byPage.get(page.path);
    const angle = page.angles.find((a) => !usedHeadlines.get(page.path).has(headlineKey(a)));
    if (!angle) { exhausted.add(page.path); continue; }
    const slug = pageSlug(page.path);
    // Numbers are never reused: a pin replaced before release (queue.retired_ids) keeps its id.
    const used = [...existing.map((v) => v.id), ...(queue.retired_ids ?? []), ...(queue.held ?? []).map((h) => h.id), ...(queue.pending ?? []).map((h) => h.id)].filter((id) => id.startsWith(`${slug}-`)).map((id) => Number(id.slice(slug.length + 1))).filter(Number.isFinite);
    const n = Math.max(existing.length, ...used, 0) + 1;
    seq += 1;
    const variant = {
      id: `${slug}-${String(n).padStart(2, '0')}`,
      seq,
      path: page.path,
      eyebrow: angle.eyebrow,
      headline: angle.headline,
      subline: angle.subline,
      title: angle.title,
      description: angle.description,
      layout: layouts[(n - 1 + slugOffset(slug)) % layouts.length],
      palette: palettes[(n - 1 + 2 * slugOffset(slug)) % palettes.length],
      art: pickArt(page.art, new Set(existing.map((v) => v.art)), n - 1 + slugOffset(slug)),
      ...(page.topic ? { topic: page.topic } : {}),
      ...(queue.config.generation ? { generation: queue.config.generation } : {}),
      release_date: null
    };
    existing.push(variant);
    usedHeadlines.get(page.path).add(headlineKey(angle));
    planned.push(variant);
  }
  return planned;
}

/**
 * The photo for a page's next pin: the preferred one (by rotation) unless another pin of the
 * page already shows it, else the next of the page's photos no pin of the page shows. Only
 * when every photo is taken does a photo repeat. (A repeat on /wedding-budget-tradeoffs held
 * the drip red from 2 Dec 2026: the rotation ignored photos a --redraw had moved.)
 */
export function pickArt(art, used, preferred = 0) {
  if (!art?.length) return undefined;
  for (let k = 0; k < art.length; k += 1) {
    const a = art[(preferred + k) % art.length];
    if (!used.has(a)) return a;
  }
  return art[preferred % art.length];
}

/**
 * Pins not yet released whose photo repeats another pin of the same page take a photo of
 * the page no pin shows. Released pins (live on Pinterest) and pins `fixed(v)` names (a
 * frozen generation she approved as drawn) never change and win the photo; among the
 * others the earliest (by seq) keeps it. Returns the pins that changed, so the caller can
 * drop their drawn image and redraw them.
 */
export function dedupePageArt(variants, pages, today, fixed = () => false) {
  const changed = [];
  const released = (v) => (!!v.release_date && v.release_date <= today) || fixed(v);
  for (const page of pages) {
    if (!page.art?.length) continue;
    const pins = variants.filter((v) => v.path === page.path).sort((a, b) => Number(released(b)) - Number(released(a)) || (a.seq ?? 0) - (b.seq ?? 0));
    const used = new Set();
    for (const v of pins) {
      if (used.has(v.art) && !released(v)) {
        const a = pickArt(page.art, used);
        if (!used.has(a)) { v.art = a; changed.push(v); }
      }
      used.add(v.art);
    }
  }
  return changed;
}

const headlineKey = (a) => `${a.headline}|${a.subline}`.toLowerCase().replace(/\s+/g, ' ');
const slugOffset = (slug) => [...slug].reduce((sum, c) => sum + c.charCodeAt(0), 0);

/**
 * The Pinterest stop rule (spry brain, Growth playbook, 1 Nov 2026): 0 clicks at 4
 * weeks -> new format; 8 weeks -> pause (never delete). From config.pace.since, if every
 * weekly measurement for review_after_days (at least 4 of them) counted 0 Pinterest
 * visits, switch once to config.pace.fallback (headline-led layouts); if 4 more weeks
 * after that still count 0, pause: no new pins are dated, nothing published is removed.
 * `history` is reports/pinterest/metrics_history.json (only MEASURED rows count; a
 * named stop is not a zero). Returns { action: 'keep' | 'fallback' | 'pause', reason }.
 */
export function decidePace(config, history, today) {
  const pace = config.pace;
  if (!pace?.since) return { action: 'keep', reason: 'no pace rule configured' };
  if (pace.paused_at) return { action: 'pause', reason: `paused since ${pace.paused_at}` };
  const from = pace.fell_back_at ?? pace.since;
  const due = addDays(from, pace.review_after_days ?? 28);
  if (today < due) return { action: 'keep', reason: `review on ${due}` };
  const weeks = new Map();
  for (const row of history ?? []) {
    if (row?.status !== 'MEASURED' || typeof row.generated_at !== 'string' || row.generated_at.slice(0, 10) < from) continue;
    weeks.set(row.generated_at.slice(0, 10), Number(row.total ?? NaN));
  }
  const totals = [...weeks.values()];
  if (totals.length < 4) return { action: 'keep', reason: `only ${totals.length} measured week(s) since ${from}; 4 needed` };
  const visits = totals.reduce((a, n) => a + (Number.isFinite(n) ? n : 0), 0);
  if (totals.some((n) => !Number.isFinite(n)) || visits > 0) return { action: 'keep', reason: `${visits} Pinterest visit(s) in ${totals.length} measured weeks since ${from}` };
  if (!pace.fell_back_at) return { action: 'fallback', reason: `0 Pinterest visits in ${totals.length} measured weeks since ${from}` };
  return { action: 'pause', reason: `0 Pinterest visits in ${totals.length} measured weeks since the new format on ${from}` };
}

/** Apply the fallback to the queue config in place: the new pin format (and pace, if set), logged. */
export function applyFallback(config, today, reason) {
  const fb = config.pace.fallback;
  config.pins_per_day = fb.pins_per_day;
  config.layouts = [...fb.layouts];
  config.pace.fell_back_at = today;
  config.pace.log = [...(config.pace.log ?? []), { at: today, change: `new format: layouts ${fb.layouts.join('/')}, pins_per_day ${fb.pins_per_day}`, why: reason }];
  return config;
}

/** Pause in place (never delete): every unreleased variant loses its date, logged once. */
export function applyPause(config, variants, today, reason) {
  if (!config.pace.paused_at) {
    config.pace.paused_at = today;
    config.pace.log = [...(config.pace.log ?? []), { at: today, change: 'paused: no new pins dated; published pins stay', why: reason }];
  }
  for (const v of variants) if (v.release_date && v.release_date > today) v.release_date = null;
  return config;
}

/**
 * The days the weekly Pinterest visit count covers (her call 6 Nov 2026: every day since
 * the last count, not a fixed 7). The D1 log is keyed by UTC day; a count covers whole days
 * only, from the day after the last MEASURED count's last day through yesterday, so a moved
 * or missed run (a named stop is not a count) leaves no day uncounted and counts none twice.
 * Rows written before 7 Nov 2026 carry no window_to; their run day is taken as their last
 * day only partly counted, so it is counted again in full. With no measured count yet:
 * the last 7 days. Returns { from, to, days } (inclusive YYYY-MM-DD), or null when no
 * whole day has passed since the last count.
 */
export function countWindow(history, today) {
  const last = [...(history ?? [])].reverse().find((r) => r?.status === 'MEASURED' && typeof r.generated_at === 'string');
  const to = addDays(today, -1);
  const from = !last ? addDays(today, -7) : last.window_to ? addDays(last.window_to, 1) : last.generated_at.slice(0, 10);
  if (from > to) return null;
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
  return { from, to, days };
}
