import { expect, test } from '@playwright/test';

// A DJ opens the couple's day-of handoff on a small phone. The cue is the column they work from, so the
// whole run of show has to be on the screen. With no buyer link the builder page shows the sample sheet.
test.describe('the run of show fits a 320 px phone', () => {
  test.use({ viewport: { width: 320, height: 700 } });

  test('every cell, the cue included, is on the screen', async ({ page }) => {
    await page.goto('/day-of-handoff');
    const card = page.getByTestId('handoff-run');
    await expect(card.getByTestId('handoff-run-row').first()).toContainText('Prelude playlist');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    const pastTheCard = await card.evaluate((box) => {
      const edge = box.getBoundingClientRect().right;
      return [...box.querySelectorAll('td')].filter((cell) => cell.getBoundingClientRect().right > edge).length;
    });
    expect(pastTheCard).toBe(0);
  });
});
