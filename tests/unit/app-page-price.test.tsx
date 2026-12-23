import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import AppPage from '@/app/app/page';
import { PRODUCTS } from '@/apps/mobile/src/billing/offers';

const text = () => renderToStaticMarkup(<AppPage />).replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ');
const listed = PRODUCTS.dw_full_plan.priceUsd;

describe('the app page says what the full plan costs', () => {
  afterEach(() => { PRODUCTS.dw_full_plan.priceUsd = listed; });

  it('names the price beside "one payment, never a subscription"', () => {
    expect(text()).toContain('one payment, never a subscription');
    expect(text()).toContain(`$${listed.toFixed(2)} per wedding (US price`);
  });

  it('reads it from the app price table, so a price change there changes the page', () => {
    PRODUCTS.dw_full_plan.priceUsd = 12.34;
    expect(text()).toContain('$12.34 per wedding');
    expect(text()).not.toContain(`$${listed.toFixed(2)} per wedding`);
  });
});
