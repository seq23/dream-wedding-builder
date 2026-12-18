import { describe, expect, it } from 'vitest';
import { checkoutHealth, priceEnvKeyForProduct } from '@/lib/checkout-contract';
import { governedProducts } from '@/lib/products';

// 18 Dec 2026: production lost STRIPE_MODE and every price id; every Buy button answered 503 and nothing noticed.
describe('checkout health', () => {
  const live = Object.fromEntries([['STRIPE_MODE', 'live'], ['STRIPE_SECRET_KEY', 'sk_live_x'],
    ...governedProducts.map((p) => [priceEnvKeyForProduct(p.id), `price_${p.id}`])]);
  it('is OK only when every product on sale can check out', () => {
    expect(checkoutHealth(governedProducts, live)).toEqual({ ok: true, checked: governedProducts.length, broken: [] });
  });
  it('fails for every product when the mode is missing, naming the setting and no value', () => {
    const h = checkoutHealth(governedProducts, { ...live, STRIPE_MODE: undefined });
    expect(h.ok).toBe(false);
    expect(h.broken).toHaveLength(governedProducts.length);
    expect(JSON.stringify(h)).not.toContain('sk_live_x');
  });
  it('names the one product whose price id is missing', () => {
    const h = checkoutHealth(governedProducts, { ...live, STRIPE_CLOSEOUT_KIT_PRICE_ID: undefined });
    expect(h.broken).toEqual([{ id: 'closeout-kit', error: 'Missing STRIPE_CLOSEOUT_KIT_PRICE_ID' }]);
  });
  it('a test key under live mode is broken, and an empty list never passes', () => {
    expect(checkoutHealth(governedProducts, { ...live, STRIPE_SECRET_KEY: 'sk_test_x' }).ok).toBe(false);
    expect(checkoutHealth([], live).ok).toBe(false);
  });
});
