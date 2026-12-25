// Every search page on weddingplannerfree.com asks the reader to use the planner or get the
// app: once right after the answer, once at the end (task cta, 25 Dec 2026). Read off the
// rendered HTML by validate_rendered_seo_contract.mjs. Pages that must not carry it, or
// whose main button is something else, are listed with the reason in data/app_ask.json.

export const ASK_HOST = 'weddingplannerfree.com';
const LATE_NOTE = 0.3;
const LATE_FAIL = 0.4;

const TOP = /data-testid="(?:app-ask-top|promo-planner-link)"/;
// app-ask-end-stores: a guide or landing page already ends on its planner button, and the
// store links join that row (components/AppAsk.tsx AppStoreLinks).
const END = /data-testid="(?:app-ask-end(?:-stores)?|promo-planner-link-bottom)"/;
// Our own store links go through /go/, so a direct store link is somebody else's.
const RIVAL_STORE = /href="https?:\/\/(?:apps\.apple\.com|play\.google\.com)\//;
// Any way into the planner or the app. Used to count before and after with one measure.
const WAY_IN = /<a\b[^>]*href="[^"]*(?:\/free-wedding-planner|\/go\/(?:app-store|google-play))/;

const words = (html) => html.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;

/** Where each ask sits in the page's <main>. A position is the share of words above it. */
export function askFacts(html) {
  const main = (html.match(/<main\b[\s\S]*<\/main>/i)?.[0] ?? '')
    .replace(/<(script|style|nav|noscript)\b[\s\S]*?<\/\1>/gi, ' ');
  const total = Math.max(words(main), 1);
  const find = (re) => {
    const found = main.search(re);
    return found < 0 ? null : main.lastIndexOf('<', found);
  };
  const share = (index) => (index === null ? null : words(main.slice(0, index)) / total);
  const top = find(TOP);
  const end = find(END);
  return {
    hasMain: main.length > 0,
    top,
    end,
    rival: find(RIVAL_STORE),
    topShare: share(top),
    firstShare: share(find(WAY_IN))
  };
}

/** What is wrong with one page. `excluded` is {path: reason} from data/app_ask.json. */
export function checkAsk(pathname, html, excluded) {
  const facts = askFacts(html);
  const failures = [];
  const notes = [];
  if (!facts.hasMain) return { failures: ['no <main> to read the ask from'], notes, facts };
  if (Object.hasOwn(excluded, pathname)) {
    if (/data-testid="app-ask-(?:top|end)/.test(html)) failures.push(`carries the app ask, and this page must not (${excluded[pathname]})`);
    return { failures, notes, facts };
  }
  if (facts.top === null) failures.push('no ask after the answer');
  else if (facts.topShare > LATE_FAIL) failures.push(`the first ask is ${Math.round(facts.topShare * 100)}% down the page`);
  else if (facts.topShare > LATE_NOTE) notes.push(`the first ask is ${Math.round(facts.topShare * 100)}% down the page`);
  if (facts.end === null || (facts.top !== null && facts.end <= facts.top)) failures.push('no ask at the end');
  if (facts.rival !== null && (facts.top === null || facts.rival < facts.top)) failures.push('a store link that is not ours comes before our ask');
  return { failures, notes, facts };
}

/** Totals for one run. A run that read no page has not passed. */
export function askTally() {
  const tally = { checked: 0, excluded: 0, early: 0 };
  return {
    add(pathname, facts, excluded) {
      if (Object.hasOwn(excluded, pathname)) { tally.excluded += 1; return; }
      tally.checked += 1;
      if (facts.firstShare !== null && facts.firstShare <= LATE_NOTE) tally.early += 1;
    },
    failure: () => (tally.checked === 0 ? 'app ask: checked 0 pages - a run that read nothing has not passed' : null),
    summary: () => `app ask: ${ASK_HOST} pages=${tally.checked} excluded=${tally.excluded} with a way into the planner or app in the first ${LATE_NOTE * 100}% of words=${tally.early}`
  };
}
