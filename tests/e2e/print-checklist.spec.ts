import { expect, test } from '@playwright/test';

// Two pages are titled "... to print, free". A bride taps print on her phone and hands the sheet to her
// mother: it has to be the list alone, on one sheet.
const PAGES = ['backyard-wedding-checklist-printable', 'wedding-venue-questions-checklist-pdf'];

test.describe('a page that says "to print" prints one sheet with only the list', () => {
  test.use({ viewport: { width: 320, height: 700 } });

  for (const slug of PAGES) {
    test(slug, async ({ page, baseURL }) => {
      // Production serves these as static files. The dev server redirects to itself forever on
      // /questions/<slug>, so on this machine the committed file is served at the same address.
      if (/127\.0\.0\.1|localhost/.test(baseURL ?? '')) {
        await page.route(`**/questions/${slug}`, (route) => route.fulfill({ path: `public/questions/${slug}.html`, contentType: 'text/html; charset=utf-8' }));
      }
      await page.goto(`/questions/${slug}`);
      await expect(page.getByRole('link', { name: 'Print this list on one page' })).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

      await page.evaluate(() => { window.print = () => { document.body.dataset.printed = 'yes'; }; });
      await page.getByRole('button', { name: 'Print or save as PDF' }).click();
      await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes');

      await page.emulateMedia({ media: 'print' });
      await expect(page.locator('.print-checklist input').first()).toBeVisible();
      for (const hidden of ['.site-header', 'h1', '.breadcrumb', '.faq', '.site-footer', '.print-jump']) {
        await expect(page.locator(hidden).first()).toBeHidden();
      }
      for (const format of ['Letter', 'A4'] as const) {
        const pdf = (await page.pdf({ format })).toString('latin1');
        expect(pdf.match(/\/Type\s*\/Page(?!s)/g)?.length, `${format} sheets`).toBe(1);
      }
    });
  }
});

// /printable-wedding-checklist sells a paid PDF to people who typed "free": the free print comes first,
// says what the paid one is, and puts only the list on paper.
test.describe('the printable wedding checklist page', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test('offers the free print before anything paid and prints one sheet of tick boxes', async ({ page }) => {
    await page.goto('/printable-wedding-checklist');
    await expect(page.getByTestId('print-free-line')).toHaveText('Print this list free. The dated 13-page PDF is $9.');
    const button = page.getByRole('button', { name: 'Print this list free' });
    await expect(button).toBeVisible();
    const top = (await button.boundingBox())!.y;
    for (const paid of await page.locator('article a[href*="/products/"], article a[href*="/checkout"]').all()) {
      if (await paid.isVisible()) expect((await paid.boundingBox())!.y, 'paid link above the free print').toBeGreaterThan(top);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('article h1')).toBeVisible();
    await expect(page.locator('article [data-print-list] li')).toHaveCount(15);
    await expect(page.locator('article [data-print-list] li').first()).toContainText('☐', { useInnerText: true });
    for (const hidden of ['#guide-faq', 'footer', '[data-testid="print-free-line"]']) {
      await expect(page.locator(hidden).first()).toBeHidden();
    }
    for (const format of ['Letter', 'A4'] as const) {
      const pdf = (await page.pdf({ format })).toString('latin1');
      expect(pdf.match(/\/Type\s*\/Page(?!s)/g)?.length, `${format} sheets`).toBe(1);
    }
  });
});
