// Which products a couple is offered, from what they already own. Prices approved
// 6 Nov 2026, full plan and bundle lowered 18 Dec 2026 (docs/APP_PLAN.md, task 8); every product stays switched off until the
// store accounts and RevenueCat exist (NAMED STOP [DW_STORE_NOT_SET_UP]). The one rule
// here: nobody is ever offered something that charges twice for what they already have.
import { fullPlanSummary } from '../sharingSwitch';
// Relative, not @core: the store tools run this file from another folder, where the app's path names do not resolve.
import { FULL_PLAN_PRICE_USD } from '../../../../lib/app-price';
export type Entitlement = 'full_plan' | 'printables' | 'day_of_kit';
export type ProductId = 'dw_full_plan' | 'dw_planner_printables' | 'dw_printables_topup' | 'dw_day_of_kit' | 'dw_new_event';

export const PRODUCTS: Record<ProductId, { priceUsd: number; grants: Entitlement[] }> = {
  dw_full_plan: { priceUsd: FULL_PLAN_PRICE_USD, grants: ['full_plan'] }, // one price for good (plan Phase 9, 18 Dec 2026); the launch offer is gone
  // The bundle follows the full plan down, so bought in steps (full plan, then the top-up) it still costs the same.
  dw_planner_printables: { priceUsd: 29.99, grants: ['full_plan', 'printables', 'day_of_kit'] },
  dw_printables_topup: { priceUsd: 19.99, grants: ['printables'] },
  dw_new_event: { priceUsd: FULL_PLAN_PRICE_USD, grants: ['full_plan'] }, // a new event is the same full plan, so the same price
  dw_day_of_kit: { priceUsd: 9.99, grants: ['day_of_kit'] },
};

/** Each product's name, on the buy screen and as its Google Play product title. */
export const OFFER_NAME: Record<ProductId, string> = {
  dw_planner_printables: 'Full plan + printables', dw_full_plan: 'Full wedding plan', dw_printables_topup: 'Printables kit',
  dw_day_of_kit: 'Wedding day-of kit', dw_new_event: 'Full plan for a new event',
};
/** What each one is, on the buy screen. "Printables" is never left unexplained. */
export const OFFER_DETAIL: Record<ProductId, string> = {
  dw_full_plan: fullPlanSummary().offer,
  dw_planner_printables: 'The full plan, plus printables: files to print or fill in (checklist PDF, budget spreadsheet, seating chart maker, timeline template, venue comparison, vendor and payment trackers), and the day-of kit, in one payment.',
  dw_printables_topup: 'Files to print or fill in: checklist PDF, budget spreadsheet, seating chart maker, timeline template, venue comparison, vendor and payment trackers.',
  dw_day_of_kit: 'For the day itself: the run sheet, a contact list and day-of checklists, to print or fill in.',
  dw_new_event: 'One new event, paid once.',
};
/**
 * The bundle nudge: a small tag over the bundle card, never a pre-selection and never a
 * countdown (launch kit, 21 Nov 2026; the tag-over-the-bigger-plan shape is the common one in
 * shipped one-time-purchase paywalls). It claims no saving: bought in steps (full plan, then the
 * top-up) the same things cost about the same, so the tag says only what is true, all at once.
 */
export const OFFER_TAG: Partial<Record<ProductId, string>> = { dw_planner_printables: 'Everything, one payment' };
/** The buy screen's opening line, true for every couple who sees it (owners see the extras below it): what she pays for, and what she never pays for. */
export const PRICE_PROMISE = 'The full plan is one payment for this wedding, even if the date moves. No subscription, no trial clock. Your free plan stays free.';
/** Nothing is chosen for her: only a new event, the one thing that screen sells, starts selected. */
export function initialChoice(offers: ProductId[]): ProductId | undefined {
  return offers.length === 1 && offers[0] === 'dw_new_event' ? offers[0] : undefined;
}
/** The buy button names what she chose and what it costs. */
export function buyLabel(name: string, price: string | undefined): string {
  return price ? `Get ${name} · ${price} ›` : `Get ${name} ›`;
}

/**
 * The one buy button's words. While the store's payment sheet is open the
 * chosen offer shows busy; "Choose one above" only when nothing is chosen.
 */
/** How long the paywall waits for store prices before it says the store is away. */
export const PRICE_WAIT_MS = 8000;
/** No store key, or prices asked for and none came. A preview has its own note. */
export function storeIsAway(s: { available: boolean; preview: boolean; failed: boolean; offers: number }): boolean {
  return !s.preview && (!s.available || (s.failed && s.offers > 0));
}
/** A price fact set beside ours, never a claim that the app replaces the person. The figure is Joy's 2026 cost
 *  guide (updated 12 August 2026), the source data/planner-landings.ts names on the site. */
export const COORDINATOR_COMPARE = 'A day-of coordinator in the US runs about $1,800. This is one payment, for your whole wedding.';
/** Only under the full plan, and only once our own price is on the screen: the store's, or the preview's list price. */
export function compareLine(id: ProductId, s: { price?: string; paid: boolean; preview: boolean }): string | null {
  return id === 'dw_full_plan' && !s.paid && (s.price || s.preview) ? COORDINATOR_COMPARE : null;
}
/** The line under an offer. Away with no price: no line, never a price that is not coming. */
export function priceLine(s: { price?: string; paid: boolean; preview: boolean; away: boolean; usd: number }): string | null {
  if (s.paid) return 'Already paid';
  if (s.price) return s.price;
  if (s.preview) return `$${s.usd.toFixed(2)}, paid once`;
  return s.away ? null : 'Loading the price…';
}
export function buyButtonLabel(s: {
  available: boolean; preview: boolean; selected?: ProductId; name: string; price?: string;
  buying: boolean; storeName: string;
}): string {
  if (!s.available) return s.preview ? 'Buying is off in this preview' : 'The store is not answering';
  if (!s.selected) return 'Choose one above';
  if (s.selected === 'dw_new_event') return s.buying ? 'Starting your new event…' : 'Start my new event ›';
  if (s.buying) return `Opening the ${s.storeName}…`;
  return buyLabel(s.name, s.price);
}

/** In display order: the full plan first, the bundle after it. */
export function offersFor(owned: Iterable<Entitlement>, newPaidEvent = false): ProductId[] {
  if (newPaidEvent) return ['dw_new_event'];
  const has = new Set(owned);
  // The printables already hold the timeline pages the Day-of kit sells.
  if (has.has('printables')) return [];
  // Owners of the full plan get the top-up (same total as the bundle), never the bundle.
  if (has.has('full_plan')) return has.has('day_of_kit') ? ['dw_printables_topup'] : ['dw_printables_topup', 'dw_day_of_kit'];
  return ['dw_full_plan', 'dw_planner_printables'];
}
