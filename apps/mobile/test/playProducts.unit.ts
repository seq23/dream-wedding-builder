// The Google Play catalog the shared tool (~/bin/play-products) reads. The tool itself (plan, apply,
// outages, offers) is tested in seq-bin (tests/store/play-products.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore plain JavaScript module
import { catalog } from '../scripts/store/play-products.mjs';
import { catalog as revenuecat } from '../scripts/revenuecat/setup';

type P = { id: string; title: string; description: string; priceUsd: number | null; offers?: unknown[] };
const products: P[] = catalog.products;

// The approved store prices (6 Nov 2026; full plan, bundle and new event lowered 18 Dec 2026), written out by hand
// so a change in the code fails here first.
const APPROVED: Record<string, number> = {
  dw_full_plan: 9.99, dw_planner_printables: 29.99, dw_printables_topup: 19.99, dw_day_of_kit: 9.99, dw_new_event: 9.99,
};

test('Play gets every product RevenueCat sells, at the approved price, with a listing Play accepts', () => {
  assert.equal(catalog.packageName, revenuecat.bundleId);
  assert.equal(catalog.revenuecat, revenuecat, 'the order guard checks this app\'s RevenueCat catalog');
  assert.deepEqual(products.map(p => p.id), revenuecat.products.map(p => p.id));
  assert.deepEqual(Object.fromEntries(products.map(p => [p.id, p.priceUsd])), APPROVED);
  for (const p of products) {
    assert.ok(p.title.length > 0 && p.title.length <= 55, p.id);
    assert.ok(p.description.length > 0 && p.description.length <= 200, p.id);
    assert.doesNotMatch(`${p.title} ${p.description}`, /\$\d/, `${p.id}: no price in the text, Play shows it in the buyer's currency`);
  }
});

test('the full plan is $9.99 for good: one list price, no launch offer on Play', () => {
  assert.deepEqual(products.filter(p => p.offers?.length).map(p => p.id), []);
  assert.equal(products.find(p => p.id === 'dw_full_plan')?.priceUsd, 9.99);
  // Bought in steps (full plan, then the top-up), the bundle's things cost the same as the bundle.
  assert.ok(Math.abs(APPROVED.dw_full_plan + APPROVED.dw_printables_topup - APPROVED.dw_planner_printables) <= 0.011);
});
