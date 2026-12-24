// What a walk of the merged 1.0.3 build as a customer found (23 Dec 2026), one test per fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COORDINATOR_COMPARE, compareLine, priceLine, storeIsAway } from '../src/billing/offers';
import { lockedPlanRows } from '../src/planTasks';
import { firstRoute } from '../src/firstScreen';
import { PLAN_WINDOWS } from '@core/dated-plan';

const src = (path: string) => readFileSync(path, 'utf8');
const PAYWALL = 'app/(tabs)/more/full-plan.tsx';

test('a store that does not answer leaves no "Loading the price…" behind, and a preview is never "away"', () => {
  assert.equal(storeIsAway({ available: false, preview: false, failed: false, offers: 3 }), true);
  assert.equal(storeIsAway({ available: true, preview: false, failed: true, offers: 3 }), true);
  assert.equal(storeIsAway({ available: true, preview: false, failed: false, offers: 3 }), false);
  assert.equal(storeIsAway({ available: true, preview: false, failed: true, offers: 0 }), false, 'nothing left to sell is not an outage');
  assert.equal(storeIsAway({ available: false, preview: true, failed: true, offers: 3 }), false);
  const offer = { paid: false, preview: false, usd: 14.99 };
  assert.equal(priceLine({ ...offer, away: false }), 'Loading the price…');
  assert.equal(priceLine({ ...offer, away: true }), null, 'away: no line, and never a typed-in price');
  assert.equal(priceLine({ ...offer, away: false, price: '€14.99' }), '€14.99');
  assert.equal(priceLine({ ...offer, away: true, paid: true }), 'Already paid');
  assert.equal(priceLine({ ...offer, away: false, preview: true }), '$14.99, paid once');
});

test('the paywall offers Try again when the store is away, and Restore whether or not it answers', () => {
  const screen = src(PAYWALL);
  assert.match(screen, /storeIsAway\(\{ available: purchases\.available, preview: PREVIEW, failed: pricesFailed/);
  assert.match(screen, /onPress=\{\(\) => \{ void loadPrices\(\); \}\}[^\n]*Try again/);
  assert.match(screen, /checkoutCatalog\(purchases, offering\.current, PRICE_WAIT_MS\)/);
  assert.match(screen, /\{!PREVIEW \? <Pressable[^\n]*restore it ›/);
  assert.doesNotMatch(screen, /purchases\.available \? <Pressable/);
  assert.match(screen, /if \(kind === 'restore' && !purchases\.available\) \{[^}]*setError\(RESTORE_AWAY\); return; \}/, 'no error code reaches her');
});

test('a locked sample row never shows a day that has passed', () => {
  const today = '2026-12-23', wedding = '2027-06-23';
  const rows = PLAN_WINDOWS.flatMap(w => lockedPlanRows(wedding, w.id, today));
  assert.ok(rows.some(r => r.dueOn === null) && rows.some(r => r.dueOn !== null));
  for (const row of rows) assert.ok(row.dueOn === null || row.dueOn >= today, `${row.text} ${row.dueOn}`);
  assert.match(src('app/(tabs)/plan/index.tsx'), /lockedPlanRows\(date, windowId, today\)/, 'from today, not the day she began');
  assert.match(src('app/(tabs)/payments/index.tsx'), /🔒 \{r\.text\} · \{r\.overdue \? 'Do now' : plainDate\(r\.date\)\}/);
});

test('nothing she owns wears a lock', () => {
  for (const file of ['app/(tabs)/more/index.tsx', 'app/(tabs)/more/sharing.tsx', 'app/(tabs)/plan/index.tsx']) {
    assert.doesNotMatch(src(file), /🔒 \{(sharedName|shared\.event|session\.plan|event\.name)/, file);
  }
});

test('after Delete she is on the screen a new install opens', () => {
  assert.match(src('app/(tabs)/more/index.tsx'), /router\.replace\('\/'\);/);
  assert.equal(firstRoute(null), '/feel');
  assert.match(src('app/index.tsx'), /<Redirect href=\{firstRoute\(date\)\}/);
});

test('the launch line is centred, never a bare line under the clock', () => {
  const start = src('app/index.tsx');
  assert.match(start, /const note = [^\n]*flex: 1, alignItems: 'center', justifyContent: 'center'/);
  assert.match(start, /return note\('Opening your plan…'\)/);
  assert.doesNotMatch(start, /return <Text/);
});

function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('hints in every box can be read, and the wedding details keep a label while she types', () => {
  const theme = src('src/theme.ts');
  const hex = (name: string) => new RegExp(`${name}: '(#[0-9A-Fa-f]{6})'`).exec(theme)![1];
  for (const paper of [hex('ivory'), '#FFFFFF']) assert.ok(contrast(hex('midnightMuted'), paper) >= 4.5);
  assert.match(src('src/TypingBox.tsx'), /<TextInput placeholderTextColor=\{color\.midnightMuted\} \{\.\.\.rest\}/);
  const draft = src('app/(tabs)/plan/ai-draft.tsx');
  assert.match(draft, /<Text style=\{type\.label\}>\{detailLabels\[key\]\} \(optional\)<\/Text>/);
  assert.match(draft, /<Text style=\{type\.label\}>Your wedding in a sentence<\/Text>/);
});

test('the consent line takes the first tap with the keyboard up, on a row with a drawn box', () => {
  // React Native's default ('never') spends a tap outside the focused box on closing the keyboard.
  assert.match(src('src/ui.tsx'), /<ScrollView ref=\{scroller\} keyboardShouldPersistTaps="handled"/);
  const ui = src('src/ui.tsx'), row = ui.slice(ui.indexOf('export function CheckRow'));
  assert.match(row, /<Pressable accessibilityRole="checkbox"[^\n]*minHeight: 48/);
  assert.match(row, /width: 24, height: 24/);
  // Large text makes the row taller than the screen: a box centred in it would sit out of sight.
  assert.match(row, /alignItems: 'flex-start'/);
  const draft = src('app/(tabs)/plan/ai-draft.tsx');
  assert.match(draft, /<CheckRow label="Send my sentence to a free AI model outside the app\./);
  assert.match(draft, /const \[consent, setConsent\] = useState\(false\)/, 'never pre-ticked');
  assert.match(draft, /!ready \|\| !consent \|\| !sentence\.trim\(\)/, 'never sends without it');
});

test('price screen: the coordinator comparison sits directly under our price, and only once our price is there', () => {
  const offer = { paid: false, preview: false };
  assert.equal(compareLine('dw_full_plan', { ...offer, price: '$14.99' }), COORDINATOR_COMPARE);
  assert.equal(compareLine('dw_full_plan', offer), null, 'our price has not loaded: hidden');
  assert.equal(compareLine('dw_full_plan', { ...offer, preview: true }), COORDINATOR_COMPARE, 'the preview shows the list price');
  assert.equal(compareLine('dw_full_plan', { ...offer, paid: true, price: '$14.99' }), null, 'paid: nothing to compare');
  assert.equal(compareLine('dw_new_event', { ...offer, price: '$14.99' }), null, 'a new event is not her whole wedding');
  assert.equal(compareLine('dw_planner_printables', { ...offer, price: '$29.99' }), null);
  const screen = readFileSync(new URL('../app/(tabs)/more/full-plan.tsx', import.meta.url), 'utf8');
  assert.match(screen, /const price = priceLine\(offer\); const compare = compareLine\(id, offer\)/);
  assert.match(screen, /<Text style=\{\[type\.sub, \{ fontFamily: font\.sansBold \}\]\}>\{price\}<\/Text> : null\}\s*\{compare \? <Text style=\{type\.sub\}>\{compare\}<\/Text>/,
    'our price is bold, the comparison is directly under it and no larger');
});
