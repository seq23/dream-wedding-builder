// What the shop says has to match what it charges (selling-sites walk, 22 Dec 2026): the suite claimed
// "$52 separately, save $13" when the four tools added up to $47, three packs on sale were missing from
// /shop, kit titles read "(9)" with no dollar sign and the checklist search page showed no price.
import fs from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ShopPage from '@/app/shop/page';
import ComparePage from '@/app/shop/compare/page';
import HomePage from '@/app/page';
import SuitePage from '@/app/products/operations-suite/page';
import ProductPage, { generateMetadata } from '@/app/products/[slug]/page';
import { bookKits, kitIndexable } from '@/lib/book-kits';
import { governedProducts, products, suite } from '@/lib/products';
import { priceEnvKeyForProduct } from '@/lib/checkout-contract';
import catalog from '@/data/products/product_catalog.json';

const separately = products.reduce((sum, p) => sum + p.price, 0);
const saving = separately - suite.price;

// What a reader sees: tags and React's text-node comments removed.
const text = (node: React.ReactElement) => renderToStaticMarkup(node).replace(/<!-- -->/g, '').replace(/<script\b[\s\S]*?<\/script[^>]*>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('the suite saving is the tool prices minus the suite price', () => {
  it('matches the live price list', () => {
    expect(products.map((p) => p.id).sort()).toEqual(['budget-spreadsheet', 'checklist-pdf', 'seating-chart-maker', 'timeline-template']);
    expect(suite.standalone_value).toBe(separately);
    expect(suite.savings).toBe(saving);
  });

  it('is never typed into the catalog, so it cannot go stale', () => {
    const row = catalog.products.find((p) => p.id === 'operations-suite')!;
    expect(Object.keys(row)).not.toContain('standalone_value');
    expect(Object.keys(row)).not.toContain('savings');
  });

  it.each([
    ['home', () => <HomePage />],
    ['shop', () => <ShopPage />],
    ['compare', () => <ComparePage />],
    ['suite page', () => <SuitePage />],
    ['a product page', async () => await ProductPage({ params: Promise.resolve({ slug: 'checklist-pdf' }) })]
  ] as const)('%s states no other comparison price or saving', async (_name, page) => {
    const seen = text(await page());
    // Every "$N separately", "compared with $N separately" and "save $N" on the page.
    const separate = [...seen.matchAll(/\$\s?(\d+) separately/gi)].map((m) => Number(m[1]));
    const saved = [...seen.matchAll(/\bsave[ds]? \$\s?(\d+)/gi)].map((m) => Number(m[1]));
    expect(separate.filter((n) => n !== separately)).toEqual([]);
    expect(saved.filter((n) => n !== saving)).toEqual([]);
    expect(seen).not.toMatch(/\$\s?52\b|\$\s?13\b/);
  });

  it('is shown on the shop', () => {
    expect(text(<ShopPage />)).toContain(`Save $${saving}.`);
    expect(text(<ShopPage />)).toContain(`$${separately} $${suite.price}`);
  });
});

describe('the shop lists every pack sold on its own page', () => {
  const packs = bookKits.filter(kitIndexable);

  it('lists the three packs, each with its price and a link to its page', () => {
    expect(packs.map((k) => k.id).sort()).toEqual(['closeout-kit', 'contract-red-flag-pack', 'day-of-handoff-pack']);
    const html = renderToStaticMarkup(<ShopPage />).replace(/<!-- -->/g, '');
    const list = html.slice(html.indexOf('Printable packs</h2>'), html.indexOf('Deciding between them?'));
    for (const kit of packs) {
      const item = list.split('<li').find((part) => part.includes(`>${kit.name}</h3>`));
      expect(item, kit.name).toBeDefined();
      expect(item, kit.name).toContain(`>$${kit.price}</p>`);
      expect(item, kit.name).toContain(`href="${kit.route}"`);
    }
  });

  it.each(packs.map((k) => [k.id, k.price] as const))('%s keeps the dollar sign in its page title', async (slug, price) => {
    const meta = await generateMetadata({ params: Promise.resolve({ slug }) });
    const title = (meta.title as { absolute: string }).absolute;
    expect(title).toContain(`$${price}`);
  });
});

describe('the destination checklist search page shows the price', () => {
  it('says "$9 PDF" above the first section, at the price the catalog charges', () => {
    const html = fs.readFileSync('public/questions/destination-wedding-planning-checklist-pdf.html', 'utf8');
    const top = html.slice(html.indexOf('<h1>'), html.indexOf('<section>'));
    const price = catalog.products.find((p) => p.id === 'checklist-pdf')!.price;
    expect(top).toContain(`$${price} PDF`);
    expect(top).toContain('https://weddingplannerfree.com/products/checklist-pdf');
  });
});

describe('one product name on the page and at checkout', () => {
  // The checkout shows the Stripe product's name, "The Wedding Closeout Kit" (read live 22 Dec 2026).
  it('names the closeout kit as checkout does', () => {
    expect(bookKits.find((k) => k.id === 'closeout-kit')!.name).toBe('The Wedding Closeout Kit');
    const row = governedProducts.find((p) => p.id === 'closeout-kit') as { name: string; cta: string };
    expect(row.name).toBe('The Wedding Closeout Kit');
    expect(row.cta).toBe('Get the Wedding Closeout Kit — $9');
  });
});

// The Stripe price a buyer is sent to is looked up from the product id (STRIPE_<ID>_PRICE_ID), and the
// button posts the sku. None of those, and no price, moves with this change.
describe('every product opens the checkout it opened before', () => {
  it('keeps every id, sku, price and price setting', () => {
    expect(governedProducts.map((p) => `${p.id} ${p.sku} $${p.price} ${priceEnvKeyForProduct(p.id)}`)).toEqual([
      'seating-chart-maker DWB-SEATING-001 $14 STRIPE_SEATING_CHART_MAKER_PRICE_ID',
      'budget-spreadsheet DWB-BUDGET-001 $12 STRIPE_BUDGET_SPREADSHEET_PRICE_ID',
      'timeline-template DWB-TIMELINE-001 $12 STRIPE_TIMELINE_TEMPLATE_PRICE_ID',
      'checklist-pdf DWB-CHECKLIST-001 $9 STRIPE_CHECKLIST_PDF_PRICE_ID',
      'operations-suite DWB-SUITE-001 $39 STRIPE_OPERATIONS_SUITE_PRICE_ID',
      'courthouse-wedding-kit DWB-COURTHOUSE-001 $9 STRIPE_COURTHOUSE_WEDDING_KIT_PRICE_ID',
      'wedding-vows-workbook DWB-VOWS-001 $9 STRIPE_WEDDING_VOWS_WORKBOOK_PRICE_ID',
      'maid-of-honor-kit DWB-MOH-001 $9 STRIPE_MAID_OF_HONOR_KIT_PRICE_ID',
      'day-of-handoff-pack DWB-HANDOFF-001 $15 STRIPE_DAY_OF_HANDOFF_PACK_PRICE_ID',
      'contract-red-flag-pack DWB-CONTRACT-001 $12 STRIPE_CONTRACT_RED_FLAG_PACK_PRICE_ID',
      'closeout-kit DWB-CLOSEOUT-001 $9 STRIPE_CLOSEOUT_KIT_PRICE_ID'
    ]);
  });
});
