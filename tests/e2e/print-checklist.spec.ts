import { expect, test } from '@playwright/test';

// Two pages are titled "... to print, free". A bride taps print on her phone and hands the sheet to her
// mother: it has to be the list alone, on one sheet.
const PAGES = ['backyard-wedding-checklist-printable', 'wedding-venue-questions-checklist-pdf'];

test.describe('a page that says "to print" prints one sheet with only the list', () => {
  test.use({ viewport: { width: 320, height: 700 } });

  for (const slug of PAGES) {
    test(slug, async ({ page }) => {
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
