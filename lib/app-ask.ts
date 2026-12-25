// The one ask a search reader meets right after the page's answer, and again at the end
// (task cta, 25 Dec 2026): one line about this page's topic, the free planner first,
// then the app in the stores it is listed in. Pure data and links, so React templates
// (components/AppAsk.tsx) and the question-page route (lib/question-page.ts) say the
// same thing. The built-site gate is scripts/validators/validate_rendered_seo_contract.mjs.
import askData from '@/data/app_ask.json';
import { FULL_PLAN_PRICE_USD } from './app-price';
import { goPath, listedStores } from './app-stores';
import { plannerHref, type PlannerSeed } from './planner-seed';
import { hrefFrom } from './site-config';

export type AskPlace = 'top' | 'end';

/** One line per page, keyed by path (data/app_ask.json). A page published later gets the default. */
export const ASK_LINES: Record<string, string> = askData.lines;
export const DEFAULT_ASK_LINE: string = askData.default;

export const askLine = (path: string): string => ASK_LINES[path] ?? DEFAULT_ASK_LINE;

/** The planner link for this page and place. The cta value tells the top ask from any other link. */
export function askPlannerHref(host: string, path: string, place: AskPlace, seed: PlannerSeed = {}): string {
  const base = plannerHref(seed);
  const slug = path.split('/').filter(Boolean).pop() ?? 'home';
  return hrefFrom(host, `${base}${base.includes('?') ? '&' : '?'}page_kind=ask&slug=${slug}&cta=ask-${place}`);
}

/** Text links to each listed store, tagged by place. No listed store, no link. */
export function askStoreLinks(place: AskPlace): { id: string; href: string; label: string }[] {
  return listedStores().map((store) => ({
    id: store.id,
    href: `${goPath(store.id)}?at=ask-${place}`,
    label: store.id === 'app-store' ? 'Get the iPhone app' : 'Get the Android app'
  }));
}

export const PLANNER_BUTTON_LABEL = 'Open the free wedding planner ›';

/** What is free and what costs money. A page that sets no price of ours beside a rival's passes withPrice false. */
export const askTerms = (withPrice = true): string => {
  const planner = 'The planner is free in your browser, no account.';
  if (askStoreLinks('top').length === 0) return planner;
  const full = withPrice ? `, and its full plan is $${FULL_PLAN_PRICE_USD} once per wedding (US price)` : ', with an optional full plan';
  return `${planner} The app costs nothing to install${full}.`;
};
