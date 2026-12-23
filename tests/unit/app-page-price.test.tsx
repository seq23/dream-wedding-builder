import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AppPage from '@/app/app/page';

// The shared price, held in a box so one test can change it and watch the page follow.
const price = vi.hoisted(() => ({ value: undefined as number | undefined }));
vi.mock('@/lib/app-price', async (original) => {
  const real = await original<typeof import('@/lib/app-price')>();
  return { get FULL_PLAN_PRICE_USD() { return price.value ?? real.FULL_PLAN_PRICE_USD; } };
});

const text = () => renderToStaticMarkup(<AppPage />).replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ');

describe('the app page says what the full plan costs', () => {
  afterEach(() => { price.value = undefined; });

  it('names the price beside "one payment, never a subscription"', () => {
    expect(text()).toContain('one payment, never a subscription');
    expect(text()).toContain('$9.99 per wedding (US price');
  });

  it('reads the shared price, so a price change there changes the page', () => {
    price.value = 12.34;
    expect(text()).toContain('$12.34 per wedding');
    expect(text()).not.toContain('$9.99 per wedding');
  });

  // The app's own check (apps/mobile/test/offers.unit.ts) holds its price table to the same number.
  it('keeps the page free of a second typed copy of the number', () => {
    expect(readFileSync(join(process.cwd(), 'app/app/page.tsx'), 'utf8')).not.toContain('9.99');
  });
});
