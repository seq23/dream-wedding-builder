// THE DEVICE GATE's checks (docs/device-gate.md): Dream Wedding's Release build on an iPhone Simulator,
// walked by AXe through every journey in tap-through.json and apps/mobile/store/review-notes.md.
// Each check starts from a clean install and expects what the app's own modules define, never copied strings.
// Throws AppFail when the app does the wrong thing, TestError when the harness or Simulator could not do its part.
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Check, type Ctx, type Layout,
  type Match, SHARE_ACTIONS, TestError, absent, center, closeSheet, distinct, fail, find, miss, pdfText, see, waitLines, waitScreen, want, words, pause,
} from '@seq23/device-gate';
import { PLAN_WINDOWS } from '@core/dated-plan';
import { TABS } from '../../src/screens';
import { NO_ACCOUNT_LINE } from '../../src/firstScreen';
import { PREVIEW_NOTE, RESTORE_AWAY, STORE_AWAY, partOfFullPlan } from '../../src/build';
import {
  OFFER_NAME, OFFER_TAG, PRICE_PROMISE, PRODUCTS, buyButtonLabel, offersFor,
  type ProductId,
} from '../../src/billing/offers';
import { ACTIVE_EVENT_KEY, EVENT_LEDGER_KEY } from '../../src/billing/eventStore';
import { DOWNLOAD_CACHE_KEY } from '../../src/billing/downloadStore';
import { defaultEventName } from '../../src/billing/eventName';
import { fullPlanLines } from '../../src/sharingSwitch';
import { MOODS, SEASONS, SETTINGS, readLabel } from '../../src/journey';
import { REPORT_ADDRESS } from '../../src/reportAnswer';
import { TRADITION_PREVIEWS } from '../../src/traditionPacks';
import { packetFileName } from '../../src/packet';
import { FIRST_OPEN_KEY } from '../../src/firstOpenTimes';

/** Every tab label as iOS reads it (React Navigation appends ", tab, N of M" by default). */
export const LAYOUT: Layout = {
  tabs: TABS.flatMap((t, i) => [t.label, `${t.label}, tab, ${i + 1} of ${TABS.length}`]),
};

const TOTAL_FREE_TASKS = PLAN_WINDOWS.reduce((n, w) => n + w.tasks.length, 0);
const FREE_PLAN_HEADER = `Free plan · 0 of ${TOTAL_FREE_TASKS} tasks done`;
const SEED_DATE = '2027-09-18';
const SEED_EVENT_ID = '0123456789abcdef0123456789abcdef';
const SEED_USER_ID = `$RCAnonymousID:${'a'.repeat(32)}`;
const WEDDING_DATE_KEY = 'dw.wedding-date.v1';
const REMINDER_CHOICE_KEY = 'dw.reminders.choice.v1';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TAB_PLAN = TABS.find(t => t.tab === 'plan')!.label;
const TAB_TRADITIONS = TABS.find(t => t.tab === 'traditions')!.label;
const TAB_PAYMENTS = TABS.find(t => t.tab === 'payments')!.label;
const TAB_MORE = TABS.find(t => t.tab === 'more')!.label;

/** Clean install opened on first launch (Feel step 1). */
function openFresh(c: Ctx) {
  c.sim.freshInstall(c.app);
  c.sim.launch();
  waitScreen(c, 'What should your wedding feel like?', 'Feel step 1 (first launch)', 90_000);
}

/** The first screen, the one with the wordmark, at the biggest accessibility text size: a picture for a person
 *  and the wordmark inside the screen's 402 pt. Nothing is saved yet, so a restart lands on it again. */
function firstScreenLargest(c: Ctx) {
  const size = (v: string) => c.sim.simctl(['ui', c.sim.udid, 'content_size', v]);
  const restart = () => { c.sim.terminate(); c.sim.launch(); waitScreen(c, 'What should your wedding feel like?', 'Feel step 1 after a restart', 90_000); };
  const height = () => { const e = c.ui.anywhere(NO_ACCOUNT_LINE); return e ? e.box.y2 - e.box.y1 : 0; };
  const before = height();
  if (!before) throw new TestError('first screen: the no-account line is not there to measure the text size by');
  try {
    size('accessibility-extra-extra-extra-large');
    restart();
    for (let s = 0; height() < before * 1.5; s++) {
      if (s === 30) fail(`first screen: the text did not grow at the largest size (${before} pt high before, ${height()} pt after)`);
      pause(1_000);
    }
    pause(2_000);
    c.sim.screenshot(join(c.work, 'first-screen-largest.png'));
    const mark = c.ui.anywhere('Dream Wedding Builder');
    // Held at 1.5x it is two short lines, about 57 pt tall; uncapped it is twice that and runs off the right.
    if (!mark || mark.box.x2 > 402 || mark.box.y2 - mark.box.y1 > 70) {
      fail(`Largest text: the wordmark is not held to its size (${mark ? `${mark.box.y2 - mark.box.y1} pt tall, ends at ${mark.box.x2} pt of 402` : 'not found'})`);
    }
  } finally {
    size('large');
    pause(2_000);
    restart();
  }
}

/** Clean install with @react-native-async-storage legacy manifest seeded before launch
 *  (same storage format used by .github/workflows/ios-iap-shots.yml). */
function openSeeded(c: Ctx, entries: Record<string, string>, readyText: string | RegExp = FREE_PLAN_HEADER) {
  c.sim.freshInstall(c.app);
  const dir = join(c.sim.container(), 'Library', 'Application Support', c.sim.ids.bundleId, 'RCTAsyncLocalStorage_V1');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(entries));
  c.sim.launch();
  waitScreen(c, readyText, 'Plan screen (seeded)', 90_000);
}

/** The stack header's "Back" button (sits above the scroll region, so read and tapped directly). */
function headerBack(c: Ctx) {
  const b = c.ui.tree().find(e => e.text === 'Back' && e.box.y2 < 200);
  if (!b) throw new TestError(`no header "Back" button on screen (it says: ${words(c.ui.tree())})`);
  return b;
}

function tapHeaderBack(c: Ctx) {
  const p = center(headerBack(c).box);
  c.log(`tap header Back at ${p.x},${p.y}`);
  c.ui.tapPoint(p.x, p.y, 'header-back');
}

/** What the app noted about this opening's reads (read names and milliseconds), into the run log. */
function logOpenTimes(c: Ctx) {
  try {
    const manifest = join(c.sim.container(), 'Library', 'Application Support', c.sim.ids.bundleId, 'RCTAsyncLocalStorage_V1', 'manifest.json');
    c.log(`first-open ms ${JSON.parse(readFileSync(manifest, 'utf8'))[FIRST_OPEN_KEY] ?? 'not written'}`);
  } catch { c.log('first-open ms could not be read'); }
}

/** Pictures of this screen at the biggest accessibility text size, for a person to read; the size is put back.
 *  An app already open keeps its old text size on the Simulator until it starts again (ApprovalPrep gate run
 *  51571322500, Dream Wedding 51572034885), so the app is started again and `reopen` walks back to the screen.
 *  Nothing is pictured until `grows`, a line of the screen's own text, is half as tall again; `pages` pictures, one
 *  swipe apart. `whole` asserts on the screen while the text is still that big. The size is put back and the app
 *  started again on the Plan, so the caller walks back to where it was. */
function largestText(c: Ctx, name: string, grows: Match, reopen: () => void, { pages = 2, whole }: { pages?: number; whole?: () => void } = {}) {
  const size = (v: string) => c.sim.simctl(['ui', c.sim.udid, 'content_size', v]);
  const height = () => { const e = c.ui.anywhere(grows); return e ? e.box.y2 - e.box.y1 : 0; };
  const restart = () => { c.sim.terminate(); c.sim.launch(); };
  const plan = () => waitScreen(c, 'Your plan', `${name}: the Plan after starting the app again`, 90_000);
  const before = height();
  if (!before) throw new TestError(`${name}: "${String(grows)}" is not on the screen to measure the text size by`);
  try {
    size('accessibility-extra-extra-extra-large');
    restart();
    plan();
    reopen();
    for (let s = 0; height() < before * 1.5; s++) {
      if (s === 30) fail(`${name}: the text did not grow at the largest size (${before} pt high before, ${height()} pt after a restart and 30 s)`);
      pause(1_000);
    }
    pause(2_000);
    for (let n = 1; n <= pages; n++) {
      if (n > 1) c.ui.swipeRaw(8, 650, 250);
      pause(1_000);
      c.sim.screenshot(join(c.work, `${name}-largest-${n}.png`));
    }
    whole?.();
  } finally {
    size('large');
    pause(2_000);
    restart();
  }
  plan();
}

/** Swipes until `m` is well on screen. At the largest text size the Plan is longer than the harness's own ten
 *  scrolls, so tapping a button near its end stopped on "below" (PR 370's gate run). */
function reach(c: Ctx, m: Match) {
  let was: number | undefined;
  for (let k = 0; k < 60; k++) {
    const e = c.ui.anywhere(m);
    // In the window between the header and the tab bar, or as far as the page goes (it stopped moving).
    if (e && ((e.box.y1 >= 120 && e.box.y2 <= 780) || e.box.y1 === was)) return;
    was = e?.box.y1;
    const above = e !== undefined && e.box.y1 < 120;
    c.ui.swipeRaw(8, above ? 250 : 650, above ? 650 : 250);
  }
}

export const CHECKS: Record<string, Check> = {
  /** tap-through first-open; review notes 3–4: skip straight to the plan, no preview text or account gate. */
  'first-open': {
    min: 6,
    run(c) {
      openFresh(c);
      want(c, NO_ACCOUNT_LINE, 'Feel step 1: no-account line');
      absent(c, /^Preview only|This is a preview of the app/i, 'Feel step 1: no preview text on store build');
      absent(c, /sign in|log in|create (an )?account|password/i, 'Feel step 1: no account or sign-in');
      firstScreenLargest(c);
      c.ui.tap('I already know what I want. Just give me my plan ›');
      waitScreen(c, 'When is it?', 'Feel step 4 (date)');
      c.ui.tap(/I don.t have a date yet ›/);
      // 90 s: a first opening measured 33.9 s and 34.2 s (run 51543926043, attempts 1 and 2) and 22.4 s
      // (run 51519510195); later openings under 0.5 s, main green under 0.5 s; default 30 s. Cause not proven.
      waitScreen(c, FREE_PLAN_HEADER, 'Plan screen after skipping journey', 90_000);
      logOpenTimes(c);
      want(c, PLAN_WINDOWS[0].label, 'Plan screen shows first planning window');
      absent(c, /^Preview only|This is a preview of the app/i, 'Plan screen: no preview text on store build');
      return `First open shows no-account line and no preview/sign-in; skip reaches Plan (${FREE_PLAN_HEADER})`;
    },
  },

  /** tap-through main-task; review notes 2 & 4: AI consent off by default, fixed lists used when off, reaches Plan and ticks a real task. */
  'main-task': {
    min: 13,
    run(c) {
      openFresh(c);
      c.ui.tap(/I don.t know yet/);
      c.ui.tap(SEASONS[0]);
      c.ui.tap(SETTINGS[0]);
      c.ui.tap(MOODS[0]);
      const tick = see(c, 'Yes, send my answers to the free AI model', 'Feel step 1: AI consent checkbox');
      if (tick.value === '1') miss(c, 'Feel step 1: AI consent checkbox defaulted to checked (must be off by default)');
      c.ui.tap('Continue · step 1 of 4 ›');
      waitScreen(c, 'Your wedding, described', 'Feel step 2 (description)', 45_000);
      want(c, readLabel('fixed', 'no_consent'), 'Feel step 2: fixed-lists attribution when AI consent is off');
      absent(c, readLabel('ai', 'ai'), 'Feel step 2: must not say written by AI when consent was off');
      c.ui.tap('Continue · step 2 of 4 ›');
      waitScreen(c, 'Keep what you love', 'Feel step 3 (keep picks)');
      c.ui.tap('Continue · step 3 of 4 ›');
      waitScreen(c, 'When is it?', 'Feel step 4 (date)');
      c.ui.tap(/I don.t have a date yet ›/);
      waitScreen(c, FREE_PLAN_HEADER, 'Plan screen after completing journey');
      const firstTask = PLAN_WINDOWS[0].tasks[0];
      c.ui.tap(new RegExp(`○\\s*${escapeRe(firstTask)}`));
      waitScreen(c, `Free plan · 1 of ${TOTAL_FREE_TASKS} tasks done`, 'Plan screen after ticking first task');
      want(c, new RegExp(`✓\\s*${escapeRe(firstTask)}`), 'Plan screen: ticked task shows checkmark');
      return `AI box off by default; step 2 showed "Your wedding, described" from fixed lists; reached Plan and ticked "${firstTask}" (0 → 1 of ${TOTAL_FREE_TASKS})`;
    },
  },

  /** tap-through paid-screens: Payments, Wedding week, Traditions, Packet, Reminders all stay locked unpaid. */
  'paid-screens-locked': {
    min: 18,
    run(c) {
      openSeeded(c, { [WEDDING_DATE_KEY]: SEED_DATE });
      const lockLine = partOfFullPlan('');
      const lockPart = partOfFullPlan('', 'part');

      // 1. Payments tab
      c.ui.tab(TAB_PAYMENTS);
      waitScreen(c, 'Your payment schedule', 'Payments tab (locked)');
      want(c, new RegExp(escapeRe(lockLine)), 'Payments: full-plan lock line');
      want(c, 'See the full plan ›', 'Payments: full-plan link');
      absent(c, '+ Add a payment', 'Payments unpaid: must not show Add a payment');
      absent(c, /Sample of a paid screen/, 'Payments store build: no sample banner');

      // 2. Wedding week (from Plan tab)
      c.ui.tab(TAB_PLAN);
      waitScreen(c, FREE_PLAN_HEADER, 'Plan tab');
      c.ui.tap('Wedding week · in the full plan ›');
      waitScreen(c, new RegExp(escapeRe(lockLine)), 'Wedding week (locked)');
      want(c, 'See the full plan ›', 'Wedding week: full-plan link');
      absent(c, '+ Add a contact', 'Wedding week unpaid: must not show Add a contact');
      absent(c, 'Who to call', 'Wedding week unpaid: must not show Who to call');
      tapHeaderBack(c);

      // 3. Traditions tab (one free example, full pack locked)
      c.ui.tab(TAB_TRADITIONS);
      waitScreen(c, 'Traditions', 'Traditions tab');
      want(c, new RegExp(escapeRe(lockPart)), 'Traditions list: full-plan lock line');
      c.ui.tap(TRADITION_PREVIEWS[0].name);
      waitScreen(c, 'Free example', 'Tradition pack preview');
      want(c, new RegExp(escapeRe(lockPart)), 'Tradition pack: rest of pack locked');
      want(c, 'See the full plan ›', 'Tradition pack: full-plan link');
      absent(c, 'This pack is included in your shared full plan.', 'Tradition pack unpaid: must not show shared full plan');

      // 4. Printable copy / Packet (from More tab)
      c.ui.tab(TAB_MORE);
      waitScreen(c, 'Print or send my plan ›', 'More tab');
      c.ui.tap('Print or send my plan ›');
      waitScreen(c, 'A copy to print or send', 'Printable copy screen');
      want(c, new RegExp(escapeRe(lockLine)), 'Packet: paid additions noted as part of full plan');
      absent(c, /Sample: this preview prints the full-plan copy/, 'Packet store build: no preview sample line');
      tapHeaderBack(c);

      // 5. Reminders (from More tab)
      waitScreen(c, 'Reminders ›', 'More tab after packet');
      c.ui.tap('Reminders ›');
      waitScreen(c, 'Reminders', 'Reminders screen');
      want(c, new RegExp(escapeRe(lockLine)), 'Reminders (locked)');
      want(c, 'See the full plan ›', 'Reminders: full-plan link');
      absent(c, 'Turn on reminders ›', 'Reminders unpaid: must not allow turning on reminders');

      return 'All 5 paid surfaces (Payments, Wedding week, Traditions, Packet, Reminders) locked unpaid';
    },
  },

  /** tap-through paywall (/more/full-plan): full plan features, unpaid offers from offers.ts, Terms and Privacy links. */
  paywall: {
    min: 10,
    run(c) {
      // Rule 0 sanity against the app's own catalog: all 5 products have positive prices and non-empty names.
      const allIds = Object.keys(PRODUCTS) as ProductId[];
      if (allIds.length !== 5) fail(`offers.ts defines ${allIds.length} products, expected 5`);
      for (const id of allIds) {
        if (!(PRODUCTS[id].priceUsd > 0) || !OFFER_NAME[id]) fail(`offers.ts product ${id} missing price or name`);
      }

      openSeeded(c, { [WEDDING_DATE_KEY]: SEED_DATE });
      c.ui.tab(TAB_MORE);
      c.ui.tap('See the full plan ›');
      waitScreen(c, 'The planner’s whole system, without the planner’s fee', 'Paywall screen');
      want(c, PRICE_PROMISE, 'Paywall: price promise');
      for (const line of fullPlanLines()) want(c, new RegExp(escapeRe(line)), `Paywall: feature "${line}"`);
      for (const id of offersFor([])) {
        want(c, new RegExp(escapeRe(OFFER_NAME[id])), `Paywall: unpaid offer "${OFFER_NAME[id]}"`);
      }
      if (OFFER_TAG.dw_planner_printables) {
        want(c, new RegExp(escapeRe(OFFER_TAG.dw_planner_printables)), 'Paywall: bundle tag');
      }
      // No RevenueCat key is compiled into the gate build, so the store reports unavailable (never PREVIEW_NOTE).
      want(c, STORE_AWAY, 'Paywall: store unavailable notice (no key in gate build)');
      want(c, buyButtonLabel({ available: false, preview: false, name: '', buying: false, storeName: 'App Store' }), 'Paywall: disabled buy button');
      absent(c, PREVIEW_NOTE, 'Paywall: store build never shows preview note');
      want(c, 'Terms', 'Paywall: Terms link');
      want(c, 'Privacy', 'Paywall: Privacy link');
      absent(c, /Loading the price/, 'Paywall: no loading line once the store is known to be away');
      absent(c, /day-of coordinator/, 'Paywall: no price comparison while our own price is not on the screen');
      want(c, 'Try again', 'Paywall: Try again while the store is away');
      c.sim.screenshot(join(c.work, 'paywall.png'));
      c.ui.tap(/I already bought this: restore it/);
      waitScreen(c, RESTORE_AWAY, 'Paywall: Restore says why it cannot run with the store away');
      largestText(c, 'paywall', PRICE_PROMISE, () => {
        c.ui.tab(TAB_MORE);
        c.ui.tap('See the full plan ›');
        waitScreen(c, 'The planner’s whole system, without the planner’s fee', 'Paywall at the largest size');
      }, { pages: 4, whole: () => {
        see(c, /I already bought this: restore it/, 'Largest text: Restore can be reached');
        c.sim.screenshot(join(c.work, 'paywall-largest-buttons.png'));
      } });
      return `Paywall shows promise, ${fullPlanLines().length} features, unpaid offers (${offersFor([]).map(id => OFFER_NAME[id]).join(', ')}), Terms & Privacy`;
    },
  },

  /** review notes 2 (Guideline 1.2): "Fill it in from a sentence (free AI)", marked as AI/rules, "Report this answer" shows mail/address, and saving the draft applies details to the Plan. */
  'ai-draft-report': {
    min: 14,
    run(c) {
      openSeeded(c, { [WEDDING_DATE_KEY]: SEED_DATE });
      largestText(c, 'plan-top', FREE_PLAN_HEADER, () => {});
      const toDetails = () => {
        reach(c, 'Add my guests, place and budget ›');
        c.ui.tap('Add my guests, place and budget ›');
        waitScreen(c, 'Guests, place and budget', 'Details / AI draft screen');
      };
      toDetails();
      c.sim.screenshot(join(c.work, 'details-form.png'));
      const back = headerBack(c).box;
      largestText(c, 'details-form', /^What you add here shows on the tasks/, toDetails, { pages: 3, whole: () => {
        const now = headerBack(c).box;
        // The header pill has no room to grow: a wider Back button is a word cut in half.
        if (now.x2 - now.x1 > back.x2 - back.x1 + 8) miss(c, `Largest text: the header Back button grew from ${back.x2 - back.x1}pt to ${now.x2 - now.x1}pt wide`);
        reach(c, /^Wedding date: \w/);
        see(c, /^Wedding date: \w/, 'Largest text: the whole date written out');
        c.sim.screenshot(join(c.work, 'details-form-largest-date.png'));
        reach(c, 'Fill it in from a sentence (free AI) ▾');
        see(c, 'Fill it in from a sentence (free AI) ▾', 'Largest text: the free AI button can be reached');
        c.sim.screenshot(join(c.work, 'details-form-largest-button.png'));
      } });
      toDetails();
      c.ui.tap('Fill it in from a sentence (free AI) ▾');
      const consentBox = see(c, /Send my sentence to a free AI model outside the app/, 'AI draft consent box');
      if (!/\bunchecked\b/.test(consentBox.value)) miss(c, `AI draft consent box must start unchecked (it says "${consentBox.value}")`);
      c.ui.type('Describe your wedding', 'TEST 120 guests in Austin next October with a 25000 budget');
      // Five taps, each one has to take: a consent box that eats a tap leaves Send grey and nothing sent.
      const CONSENT = /Send my sentence to a free AI model outside the app/;
      for (let n = 1; n <= 5; n++) {
        c.ui.tap(CONSENT);
        const on = /\bchecked\b/.test(see(c, CONSENT, 'AI draft consent box').value);
        if (on !== (n % 2 === 1)) miss(c, `AI draft consent box: tap ${n} left it ${on ? 'ticked' : 'unticked'}`);
      }
      c.sim.screenshot(join(c.work, 'consent-ticked.png'));
      c.ui.tap('Send for a free draft');
      waitScreen(c, 'Check your draft', 'AI draft review screen', 60_000);
      want(c, /Drafted by a free AI model\.|Filled from your sentence without AI\./, 'Draft screen: AI/rules attribution line');
      see(c, 'Report this answer', 'Draft screen: Report this answer link');
      c.ui.tap('Report this answer');
      const reported = c.ui.waitFor(
        els => find(els, new RegExp(escapeRe(REPORT_ADDRESS))) ?? find(els, /Mail|Cancel/i),
        10_000,
        'report fallback address or Mail sheet',
        false,
      );
      if (!reported) miss(c, `Report this answer: neither ${REPORT_ADDRESS} fallback nor Mail sheet showed (screen says: ${words(c.ui.tree())})`);
      else {
        c.ui.steps++;
        // If a real Mail composer opened instead of the inline fallback, dismiss it before saving the draft.
        if (!reported.text.includes(REPORT_ADDRESS)) {
          const cancel = c.ui.tree().find(e => /^Cancel$/i.test(e.text) && e.enabled);
          if (cancel) {
            const p = center(cancel.box);
            c.ui.touchPoint(p.x, p.y, 'mail-cancel');
          }
        }
      }
      c.ui.tap('Save the ticked details ›');
      waitScreen(c, 'Saved. Go back to your plan to see them on your tasks.', 'AI draft saved confirmation');
      tapHeaderBack(c);
      waitScreen(c, 'Change my guests, place and budget ›', 'Plan screen with saved draft details');
      want(c, /120 guests|Austin|\$25,000/i, 'Plan screen shows applied draft note on tasks');
      // Close and reopen: what she saved is still there.
      c.sim.terminate();
      c.sim.launch();
      waitScreen(c, 'Change my guests, place and budget ›', 'Plan screen after reopening keeps the details', 60_000);
      want(c, /120 guests|Austin|\$25,000/i, 'Saved details are still on the tasks after reopening');
      return `AI draft returned and marked; Report this answer showed "${reported?.text.slice(0, 80) ?? ''}"; draft saved and applied to Plan`;
    },
  },

  /** tap-through settings-and-delete: delete really erases the saved plan and survives app relaunch. */
  'settings-and-delete': {
    min: 12,
    run(c) {
      openSeeded(c, { [WEDDING_DATE_KEY]: SEED_DATE });
      c.ui.tab(TAB_MORE);
      waitScreen(c, /^Wedding date: /, 'More shows seeded wedding date before delete');
      c.ui.tap('Delete my plan from this phone');
      waitScreen(c, 'Delete this plan from this phone?', 'Delete confirmation');
      c.ui.tap('Yes, delete from this phone');
      waitScreen(c, 'What should your wedding feel like?', 'Delete lands on the same first screen as a new install');

      // Relaunch from cold start: deleted date must route back to Feel step 1, not the old Plan.
      c.sim.terminate();
      c.sim.launch();
      waitScreen(c, 'What should your wedding feel like?', 'Feel step 1 after delete and relaunch', 60_000);
      c.ui.tap('I already know what I want. Just give me my plan ›');
      waitScreen(c, 'When is it?', 'Feel step 4 after relaunch');
      c.ui.tap(/I don.t have a date yet ›/);
      waitScreen(c, FREE_PLAN_HEADER, 'Empty plan after relaunch');
      c.ui.tab(TAB_MORE);
      want(c, 'You have not chosen a wedding date yet.', 'More after delete and relaunch');
      absent(c, /^Wedding date: /, 'More after delete: old wedding date must be gone');
      return 'Delete erased saved date; cold relaunch opened Feel step 1 and More shows no wedding date';
    },
  },

  /** Seeded Full plan owner (same ledger shape as .maestro/iap/owner-extras.yaml & new-event.yaml):
   *  verifies Printables, Day-of kit, and Full plan for a new event (the remaining 3 of 5 offers in offers.ts). */
  'owner-extras': {
    min: 10,
    run(c) {
      const ledger = JSON.stringify({
        firstEventId: SEED_EVENT_ID,
        events: [{
          id: SEED_EVENT_ID,
          name: defaultEventName(SEED_DATE),
          date: SEED_DATE,
          dateChanges: 0,
          fullPlan: true,
        }],
        extras: [],
      });
      openSeeded(c, {
        [EVENT_LEDGER_KEY]: ledger,
        [ACTIVE_EVENT_KEY]: SEED_EVENT_ID,
        [WEDDING_DATE_KEY]: SEED_DATE,
      });

      c.ui.tab(TAB_MORE);
      want(c, 'Your full plan', 'More: owner heading');
      absent(c, 'See the full plan ›', 'More: unpaid full-plan button hidden for owner');
      c.ui.tap('Add printables to my plan ›');
      waitScreen(c, 'The planner’s whole system, without the planner’s fee', 'Owner extras screen');
      for (const id of offersFor(['full_plan'])) {
        want(c, new RegExp(escapeRe(OFFER_NAME[id])), `Owner extras: offer "${OFFER_NAME[id]}"`);
      }
      absent(c, new RegExp(escapeRe(OFFER_NAME.dw_planner_printables)), 'Owner extras: must not re-offer full bundle');

      tapHeaderBack(c);
      waitScreen(c, 'Start a new event ›', 'More after owner extras');
      c.ui.tap('Start a new event ›');
      waitScreen(c, 'A new wedding event', 'New event screen');
      for (const id of offersFor(['full_plan'], true)) {
        want(c, new RegExp(escapeRe(OFFER_NAME[id])), `New event: offer "${OFFER_NAME[id]}"`);
      }
      return `Seeded owner sees ${offersFor(['full_plan']).map(id => OFFER_NAME[id]).join(', ')} and ${OFFER_NAME.dw_new_event} (no double-charge bundle)`;
    },
  },

  /** Seeded Full plan + Printables + Day-of kit owner with downloaded plan fixture:
   *  adds a real payment on Payments, adds a real contact on Wedding week, and exports the Printable Packet PDF
   *  (verifying both the generated %PDF- file on disk and the real iOS Share Sheet opening and dismissing cleanly). */
  'owner-planner-and-export': {
    min: 20,
    run(c) {
      const ledger = JSON.stringify({
        firstEventId: SEED_EVENT_ID,
        events: [{
          id: SEED_EVENT_ID,
          name: defaultEventName(SEED_DATE),
          date: SEED_DATE,
          dateChanges: 0,
          fullPlan: true,
        }],
        extras: ['printables', 'day_of_kit'],
      });
      // Fictional downloaded-plan fixture (same schema as downloadStore.unit.ts; never private product text).
      const downloadCache = JSON.stringify({
        version: 1,
        userId: SEED_USER_ID,
        list: {
          windows: [
            { id: '12-plus', label: '12+ months out' },
            { id: 'wedding-week', label: 'Wedding week' },
          ],
          tasks: [
            { id: 'gate-t1', window: '12-plus', text: 'TEST confirm venue contract', daysBefore: 365, owner: 'Couple', kind: 'task' },
            { id: 'gate-p1', window: '12-plus', text: 'TEST venue deposit', daysBefore: 300, owner: 'Couple', kind: 'payment' },
            { id: 'gate-w1', window: 'wedding-week', text: 'TEST confirm florist delivery', daysBefore: 2, owner: 'Coordinator', kind: 'task' },
          ],
        },
        packs: TRADITION_PREVIEWS.map(p => ({
          id: p.id,
          tasks: [{ id: 'fixture', windowId: '9-months', text: 'TEST tradition task', source: 'https://example.com/source' }],
        })),
        purchasedExtras: ['printables', 'day_of_kit'],
      });

      openSeeded(c, {
        [EVENT_LEDGER_KEY]: ledger,
        [ACTIVE_EVENT_KEY]: SEED_EVENT_ID,
        [WEDDING_DATE_KEY]: SEED_DATE,
        [DOWNLOAD_CACHE_KEY]: downloadCache,
        [REMINDER_CHOICE_KEY]: 'off',
      }, 'Full plan · 0 of 3 tasks done');

      // 1. Payments tab: add a real payment and verify it appears in the list & summary.
      c.ui.tab(TAB_PAYMENTS);
      waitScreen(c, 'Payment amounts saved on this phone', 'Payments tab (unlocked owner)');
      c.ui.tap('+ Add a payment');
      waitScreen(c, 'Payment details', 'Add payment form');
      c.ui.type('Who is paid', 'TEST Florist');
      c.ui.type('What the payment is for', 'TEST Centerpieces');
      c.ui.type('Amount in USD', '1250');
      c.ui.tap('Save payment');
      waitScreen(c, /TEST Florist · \$1,250\.00/, 'Saved payment in Payments list');
      want(c, /Total agreed \$1,250\.00/, 'Payments summary reflects saved payment');

      // 2. Wedding week: add a real vendor contact and verify it appears alongside the payment envelope.
      c.ui.tab(TAB_PLAN);
      waitScreen(c, 'Your wedding week ›', 'Plan tab (unlocked owner)');
      c.ui.tap('Your wedding week ›');
      waitScreen(c, 'Who to call', 'Wedding week screen (unlocked owner)');
      c.ui.tap('+ Add a contact');
      c.ui.type('Vendor name', 'TEST Coordinator');
      c.ui.type('Phone', '555-0199');
      c.ui.type('Arrival time', '10:00 AM');
      c.ui.type('Who calls if late', 'TEST Maid of Honor');
      c.ui.tap('Save contact');
      waitScreen(c, 'TEST Coordinator · 555-0199', 'Saved contact in Wedding week');
      want(c, 'Arrival: 10:00 AM · If late: TEST Maid of Honor', 'Saved contact details in Wedding week');
      want(c, /TEST Florist · \$1,250\.00/, 'Wedding week Envelopes includes saved payment');
      tapHeaderBack(c);

      // A full-plan buyer sees each tradition task with its own source (the store line's "each with its source").
      const toPack = () => {
        c.ui.tab(TAB_TRADITIONS);
        waitScreen(c, 'Traditions', 'Traditions tab (unlocked owner)');
        c.ui.tap(TRADITION_PREVIEWS[0].name);
        waitScreen(c, 'Tasks in this pack', 'Tradition pack (unlocked owner)');
      };
      toPack();
      want(c, 'TEST tradition task', 'Tradition pack: the delivered task is listed');
      want(c, /Read the source/, 'Tradition pack: the task has its source link');
      largestText(c, 'tradition-pack', 'TEST tradition task', toPack);

      // 3. Printable Packet PDF: export via "Print or send ›", verify %PDF- on disk & iOS Share Sheet opens and closes.
      c.ui.tab(TAB_MORE);
      waitScreen(c, 'Your full plan', 'More tab (owner)');
      c.ui.tap('Print or send my plan ›');
      waitScreen(c, 'A copy to print or send', 'Printable copy screen');
      const packetNames = 'TEST Sam and Alex';
      const pdfName = packetFileName({ names: packetNames, date: SEED_DATE });
      const pdfPath = join(c.sim.container(), 'Library', 'Caches', pdfName);
      rmSync(pdfPath, { force: true });
      c.ui.type('Names on the packet (optional)', packetNames);
      c.ui.tap('Print or send ›');

      const sheetLines = waitLines(c, 'share', lines => distinct(lines, SHARE_ACTIONS) >= 2, 60_000)
        ?? fail('Print or send did not open the iOS Share Sheet (OCR saw no share actions)');
      const matchedActions = [...new Set(sheetLines.filter(l => SHARE_ACTIONS.test(l.text)).map(l => l.text))];

      if (!existsSync(pdfPath)) fail(`Expected generated PDF at ${pdfName}, but file was not found in Library/Caches`);
      const pdfSize = statSync(pdfPath).size;
      const extracted = pdfText(c, pdfPath) ?? fail(`Generated PDF ${pdfName} is not a valid PDF (size=${pdfSize})`);
      if (pdfSize < 1000) fail(`Generated PDF ${pdfName} is too small (size=${pdfSize})`);
      for (const expected of [packetNames, 'Full plan', 'TEST Florist', '$1,250.00', 'TEST Coordinator', '555-0199']) {
        if (!extracted.includes(expected)) miss(c, `Generated PDF ${pdfName} missing "${expected}"`);
      }

      // Dismiss the iOS Share Sheet cleanly and confirm we return to the Packet screen without error.
      closeSheet(c, 'share', SHARE_ACTIONS);
      waitScreen(c, 'Print or send ›', 'Packet screen after dismissing Share Sheet');
      absent(c, /Could not prepare|Sharing is unavailable|Could not create the PDF/i, 'Packet: no export error');

      return `Owner added payment (TEST Florist $1,250.00), added contact (TEST Coordinator 555-0199), and exported "${pdfName}" (${pdfSize} bytes, Full plan PDF verified with payment & contact); iOS Share Sheet opened (${matchedActions.join(', ')}) and dismissed cleanly`;
    },
  },

  // CAPTURE ONLY (branch capture/dw1-send-52, never merged): real screens and the real free PDF for the
  // promo video, filmed on the released code. Free install: no purchase, no owner data.
  'promo-send': {
    min: 1,
    run(c) {
      const act = (name: string, args: string[]) => (c.ui as unknown as { act(n: string, a: string[]): void }).act(name, args);
      const shot = (name: string) => {
        pause(1500);
        c.sim.screenshot(join(c.work, `${name}.png`));
        writeFileSync(join(c.work, `${name}.json`), JSON.stringify(c.ui.tree().map(e => ({ t: e.text, b: e.box }))));
      };
      const selectWindow = (id: string) => {
        const label = PLAN_WINDOWS.find(w => w.id === id)!.label;
        reach(c, label);
        for (let k = 0; k < 6; k++) {
          const e = c.ui.anywhere(label);
          if (e && e.box.x1 >= 0 && e.box.x2 <= 402) { const p = center(e.box); c.ui.tapPoint(p.x, p.y, `window-${id}`); return; }
          const y = String(Math.round(e ? center(e.box).y : 400));
          act('swipe', ['swipe', '--start-x', '340', '--start-y', y, '--end-x', '120', '--end-y', y, '--duration', '0.8']);
          pause(1200);
        }
        fail(`window tab "${label}" never came on screen`);
      };
      type Story = { id: string; date: string; window: string; states: number[][]; add?: string };
      const oct = '2027-10-16';
      const stories: Story[] = [
        { id: '55', date: oct, window: '9-months', states: [[]], add: 'Talk to Mom about champagne' },
        { id: '57', date: '2027-04-03', window: '1-month', states: [[], [0], [0, 1], [0, 1, 2]] },
        { id: '80', date: oct, window: '12-plus', states: [[], [1]] },
        { id: '81', date: oct, window: '1-month', states: [[], [1]] },
        { id: '82', date: oct, window: '9-months', states: [[1], []] },
        { id: '83', date: oct, window: '6-months', states: [[], [3]] },
        { id: '84', date: oct, window: 'wedding-week', states: [[], [0]] },
        { id: '85', date: oct, window: 'wedding-week', states: [[], [3]] },
        { id: '86', date: oct, window: 'wedding-week', states: [[], [2]] },
        { id: '87', date: oct, window: '9-months', states: [[]], add: 'Emergency kit and snacks' },
      ];
      const failed: string[] = [];
      for (const s of stories) {
        try {
          const texts = PLAN_WINDOWS.find(w => w.id === s.window)!.tasks;
          for (const [n, ticks] of s.states.entries()) {
            const done = Object.fromEntries(ticks.map(i => [`${s.window}::${texts[i]}`, '2027-01-01T12:00:00.000Z']));
            openSeeded(c, { [WEDDING_DATE_KEY]: s.date, 'dw-plan-progress': JSON.stringify({ done, custom: [], identityVersion: 1 }) });
            shot(`${s.id}-s${n}-top`);
            selectWindow(s.window);
            shot(`${s.id}-s${n}-tabs`);
            reach(c, '+ Add your own task');
            shot(`${s.id}-s${n}-list`);
          }
          if (s.add) {
            c.ui.tap('+ Add your own task');
            waitScreen(c, 'Save task', 'Add task screen');
            shot(`${s.id}-form`);
            c.ui.type('Task', s.add);
            shot(`${s.id}-typed`);
            reach(c, 'Save task');
            c.ui.tap('Save task');
            waitScreen(c, /tasks done/, 'Plan after saving');
            shot(`${s.id}-added-top`);
            selectWindow(s.window);
            shot(`${s.id}-added-tabs`);
            reach(c, '+ Add your own task');
            shot(`${s.id}-added-list`);
          }
          reach(c, 'Print or send my plan ›');
          shot(`${s.id}-plan-button`);
          c.ui.tap('Print or send my plan ›');
          waitScreen(c, 'A copy to print or send', 'Printable copy screen');
          reach(c, 'Print or send ›');
          shot(`${s.id}-packet`);
          const pdfName = packetFileName({ names: '', date: s.date });
          const pdfPath = join(c.sim.container(), 'Library', 'Caches', pdfName);
          rmSync(pdfPath, { force: true });
          c.ui.tap('Print or send ›');
          waitLines(c, 'share', lines => distinct(lines, SHARE_ACTIONS) >= 2, 60_000)
            ?? fail('Print or send did not open the iOS Share Sheet');
          shot(`${s.id}-share`);
          if (!existsSync(pdfPath)) fail(`no PDF at Library/Caches/${pdfName}`);
          writeFileSync(join(c.work, `${s.id}-plan.pdf`), readFileSync(pdfPath));
        } catch (error) {
          failed.push(`${s.id}: ${error instanceof Error ? error.message : String(error)}`);
          c.log(`story ${s.id} not captured: ${failed[failed.length - 1]}`);
        }
      }
      if (failed.length) fail(failed.join(' | '));
      return `captured ${stories.length} stories`;
    },
  },
};
