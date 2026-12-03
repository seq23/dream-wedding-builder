// THE DEVICE GATE's checks (docs/device-gate.md): Dream Wedding's Release build on an iPhone Simulator,
// walked by AXe through every journey in tap-through.json and apps/mobile/store/review-notes.md.
// Each check starts from a clean install and expects what the app's own modules define, never copied strings.
// Throws AppFail when the app does the wrong thing, TestError when the harness or Simulator could not do its part.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Check, type Ctx, type Layout,
  TestError, absent, center, fail, find, miss, see, waitScreen, want, words,
} from '@seq23/device-gate';
import { PLAN_WINDOWS } from '@core/dated-plan';
import { TABS } from '../../src/screens';
import { NO_ACCOUNT_LINE } from '../../src/firstScreen';
import { PREVIEW_NOTE, STORE_AWAY, partOfFullPlan } from '../../src/build';
import {
  OFFER_NAME, OFFER_TAG, PRICE_PROMISE, PRODUCTS, buyButtonLabel, offersFor,
  type ProductId,
} from '../../src/billing/offers';
import { ACTIVE_EVENT_KEY, EVENT_LEDGER_KEY } from '../../src/billing/eventStore';
import { defaultEventName } from '../../src/billing/eventName';
import { fullPlanLines } from '../../src/sharingSwitch';
import { MOODS, SEASONS, SETTINGS, readLabel } from '../../src/journey';
import { REPORT_ADDRESS } from '../../src/reportAnswer';
import { TRADITION_PREVIEWS } from '../../src/traditionPacks';

/** Every tab label as iOS reads it (React Navigation appends ", tab, N of M" by default). */
export const LAYOUT: Layout = {
  tabs: TABS.flatMap((t, i) => [t.label, `${t.label}, tab, ${i + 1} of ${TABS.length}`]),
};

const TOTAL_FREE_TASKS = PLAN_WINDOWS.reduce((n, w) => n + w.tasks.length, 0);
const FREE_PLAN_HEADER = `Free plan · 0 of ${TOTAL_FREE_TASKS} tasks done`;
const SEED_DATE = '2027-09-18';
const SEED_EVENT_ID = '0123456789abcdef0123456789abcdef';
const WEDDING_DATE_KEY = 'dw.wedding-date.v1';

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

/** Clean install with @react-native-async-storage legacy manifest seeded before launch
 *  (same storage format used by .github/workflows/ios-iap-shots.yml). */
function openSeeded(c: Ctx, entries: Record<string, string>) {
  c.sim.freshInstall(c.app);
  const dir = join(c.sim.container(), 'Library', 'Application Support', c.sim.ids.bundleId, 'RCTAsyncLocalStorage_V1');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(entries));
  c.sim.launch();
  waitScreen(c, FREE_PLAN_HEADER, 'Plan screen (seeded date)', 90_000);
}

/** Taps the stack header's "Back" button (sits above the scroll region, so tapped directly). */
function tapHeaderBack(c: Ctx) {
  const b = c.ui.tree().find(e => e.text === 'Back' && e.box.y2 < 200);
  if (!b) throw new TestError(`no header "Back" button on screen (it says: ${words(c.ui.tree())})`);
  const p = center(b.box);
  c.log(`tap header Back at ${p.x},${p.y}`);
  c.ui.tapPoint(p.x, p.y, 'header-back');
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
      c.ui.tap('I already know what I want. Just give me my plan ›');
      waitScreen(c, 'When is it?', 'Feel step 4 (date)');
      c.ui.tap(/I don.t have a date yet ›/);
      waitScreen(c, FREE_PLAN_HEADER, 'Plan screen after skipping journey');
      want(c, PLAN_WINDOWS[0].label, 'Plan screen shows first planning window');
      absent(c, /^Preview only|This is a preview of the app/i, 'Plan screen: no preview text on store build');
      return `First open shows no-account line and no preview/sign-in; skip reaches Plan (${FREE_PLAN_HEADER})`;
    },
  },

  /** tap-through main-task; review notes 2 & 4: AI consent off by default, fixed lists used when off, reaches "Your wedding, described". */
  'main-task': {
    min: 11,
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
      return 'AI box off by default; step 2 showed "Your wedding, described" from fixed lists; reached Plan';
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
      waitScreen(c, 'What the full plan adds', 'Paywall screen');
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
      return `Paywall shows promise, ${fullPlanLines().length} features, unpaid offers (${offersFor([]).map(id => OFFER_NAME[id]).join(', ')}), Terms & Privacy`;
    },
  },

  /** review notes 2 (Guideline 1.2): "Fill it in from a sentence (free AI)", marked as AI/rules, "Report this answer" shows mail/address. */
  'ai-draft-report': {
    min: 10,
    run(c) {
      openSeeded(c, { [WEDDING_DATE_KEY]: SEED_DATE });
      c.ui.tap('Add my guests, place and budget ›');
      waitScreen(c, 'Guests, place and budget', 'Details / AI draft screen');
      c.ui.tap('Fill it in from a sentence (free AI) ▾');
      const consentBox = see(c, /Send my sentence to a free AI model outside the app/, 'AI draft consent box');
      if (consentBox.value === '1') miss(c, 'AI draft consent box defaulted to checked (must start off)');
      c.ui.type('Describe your wedding', 'TEST 120 guests in Austin next October with a 25000 budget');
      c.ui.tap(/Send my sentence to a free AI model outside the app/);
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
      else c.ui.steps++;
      return `AI draft returned and marked; Report this answer showed "${reported?.text.slice(0, 80) ?? ''}"`;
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
      waitScreen(c, 'When is your wedding?', 'Welcome screen after delete');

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
      waitScreen(c, 'What the full plan adds', 'Owner extras screen');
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
};
