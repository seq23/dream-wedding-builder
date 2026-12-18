// The three $9 book kits went on sale once their Stripe prices existed (owner, 8 Nov 2026). The $15 Day-of
// Handoff Pack, the $12 Vendor Contract Red-Flag Pack and the $9 After-the-Wedding Closeout Kit (18 Dec 2026)
// are built and recorded the same way and stay off sale until their prices exist.
// While a kit is off sale it is unlisted (no page, no checkout, no companion button); the day on_sale flips,
// its book's companion page leads with it and keeps the old product second.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bookKits, companionCtas, kitOnSale } from '@/lib/book-kits';
import { FREE_GUIDES } from '@/components/BookKitPage';
import { productBySku } from '@/lib/products';
import { priceEnvKeyForProduct } from '@/lib/checkout-contract';
import hubs from '@/data/seo/hub_pages.json';
import downloads from '@/product-builds/manifests/download_manifest.json';
import releases from '@/product-builds/r2/release_manifest.json';

const page = (hubs as any).pages['amazon/wedding-vows'];
const PRICES: Record<string, number> = { 'day-of-handoff-pack': 15, 'contract-red-flag-pack': 12 };
const PACKS = [...Object.keys(PRICES), 'closeout-kit']; // built, off sale until their Stripe prices exist

describe('book kits and their price gate', () => {
  // The PDFs are private (never in this repo); the committed manifests record each one's name and SHA-256.
  it('there are six kits, each with its PDF and its R2 object recorded with a checksum', () => {
    expect(bookKits.map((k) => k.id).sort()).toEqual(['closeout-kit', 'contract-red-flag-pack', 'courthouse-wedding-kit', 'day-of-handoff-pack', 'maid-of-honor-kit', 'wedding-vows-workbook']);
    for (const kit of bookKits) {
      const files = (downloads as any).products.find((p: any) => p.product_id === kit.id)?.files ?? [];
      expect(files.map((f: any) => f.path), kit.id).toEqual([kit.release.pdf]);
      expect(files[0].sha256, kit.release.pdf).toMatch(/^[a-f0-9]{64}$/);
      const packaged = (releases as any).releases.find((r: any) => r.product_id === kit.id);
      expect(packaged?.r2_key, kit.id).toBe(kit.release.r2_key);
      expect(packaged?.files, kit.id).toEqual([kit.release.pdf]);
      expect(packaged?.sha256, kit.id).toMatch(/^[a-f0-9]{64}$/);
      expect(kit.release.r2_key).toBe(`products/${kit.id}/current.zip`);
      expect(packaged?.sha256, kit.id).toBe(kit.release.zip_sha256);
      expect(packaged?.bytes, kit.id).toBe(kit.release.zip_bytes);
      expect(files[0].sha256, kit.id).toBe(kit.release.pdf_sha256);
      expect(kit.price, kit.id).toBe(PRICES[kit.id] ?? 9);
    }
  });
  it('off sale: the companion page keeps its current button only', () => {
    const off = bookKits.map((k) => ({ ...k, on_sale: false }));
    expect(companionCtas(page, off as any)).toEqual([page.book_cta]);
  });
  it('on sale today: checkout knows each book kit SKU at $9 and its price env key is the one the Worker holds', () => {
    for (const kit of bookKits.filter((k) => !PACKS.includes(k.id))) {
      expect(kitOnSale(kit), kit.id).toBe(true);
      const product = productBySku(kit.sku);
      expect(product?.price, kit.sku).toBe(9);
      expect(priceEnvKeyForProduct(kit.id)).toBe(kit.price_env_key);
    }
  });
  it('once on sale: the kit leads and the old product is second', () => {
    const live = bookKits.map((k) => (k.id === 'wedding-vows-workbook' ? { ...k, on_sale: true } : k));
    expect(companionCtas(page, live as any)).toEqual([
      { label: 'Get the Wedding Vows Workbook — $9 ›', href: '/products/wedding-vows-workbook' },
      page.book_cta,
    ]);
  });
  it('the Day-of Handoff Pack is off sale until its Stripe price exists: no catalog row, so checkout refuses its SKU', () => {
    const pack = bookKits.find((k) => k.id === 'day-of-handoff-pack')!;
    expect(kitOnSale(pack)).toBe(false);
    expect(productBySku(pack.sku)).toBeUndefined();
    expect(pack.price_env_key).toBe('STRIPE_DAY_OF_HANDOFF_PACK_PRICE_ID');
    expect(priceEnvKeyForProduct(pack.id)).toBe(pack.price_env_key);
  });
  it('the Vendor Contract Red-Flag Pack is off sale until its Stripe price exists: no catalog row, so checkout refuses its SKU', () => {
    const pack = bookKits.find((k) => k.id === 'contract-red-flag-pack')!;
    expect(kitOnSale(pack)).toBe(false);
    expect(productBySku(pack.sku)).toBeUndefined();
    expect(pack.sku).toBe('DWB-CONTRACT-001');
    expect(pack.pages).toBe(12);
    expect(pack.price_env_key).toBe('STRIPE_CONTRACT_RED_FLAG_PACK_PRICE_ID');
    expect(priceEnvKeyForProduct(pack.id)).toBe(pack.price_env_key);
    expect(pack.limits.toLowerCase()).toContain('not legal advice');
  });
  it('the After-the-Wedding Closeout Kit is off sale until its Stripe price exists: no catalog row, so checkout refuses its SKU', () => {
    const kit = bookKits.find((k) => k.id === 'closeout-kit')!;
    expect(kitOnSale(kit)).toBe(false);
    expect(productBySku(kit.sku)).toBeUndefined();
    expect(kit.sku).toBe('DWB-CLOSEOUT-001');
    expect(kit.pages).toBe(10);
    expect(kit.price).toBe(9);
    expect(kit.price_env_key).toBe('STRIPE_CLOSEOUT_KIT_PRICE_ID');
    expect(priceEnvKeyForProduct(kit.id)).toBe(kit.price_env_key);
    expect(kit.limits.toLowerCase()).toContain('not legal or tax advice');
  });
  it('every kit without a book pairs with a free page that exists', () => {
    for (const kit of bookKits.filter((k) => !k.book_slug)) {
      const guide = FREE_GUIDES[kit.id];
      expect(guide, kit.id).toBeDefined();
      expect(fs.existsSync(`app${guide.href}/page.tsx`), guide.href).toBe(true);
    }
    expect(FREE_GUIDES['contract-red-flag-pack'].href).toBe('/wedding-contract-checklist');
    expect(FREE_GUIDES['closeout-kit'].href).toBe('/name-change-after-marriage');
  });
  it('an off-sale kit is unlisted: its product route renders only kits that are on sale', () => {
    const src = fs.readFileSync('app/products/[slug]/page.tsx', 'utf8');
    expect(src).toContain('bookKits.filter(kitOnSale)');
    expect(src).toMatch(/if \(kit && kitOnSale\(kit\)\) return <BookKitPage/);
  });
});
