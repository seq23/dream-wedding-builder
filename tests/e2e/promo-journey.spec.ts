import { expect, test, type Page } from '@playwright/test';

// Panel 19 and 22 Dec 2026: a headline that says "60 seconds" is held to it. A person who
// searched "zola promo code" lands, taps the button and must see a dated plan inside that minute, without
// signing in or giving an email. No unlockBuilder() here on purpose: a real visitor has not unlocked anything.
const PAGES = ['the-knot-promo-code', 'zola-promo-code', 'joy-wedding-promo-code', 'aisle-planner-promo-code', 'appy-couple-promo-code', 'planning-wedding-promo-code', 'weddingwire-promo-code', 'the-knot-alternative', 'zola-alternative', 'is-zola-free', 'wedding-planning-apps-compared'];
const iso = (daysAhead: number) => { const d = new Date(); d.setDate(d.getDate() + daysAhead); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// The dev server compiles a route on first request; that is not the visitor's wait, so warm each route once.
async function warm(page: Page, paths: string[]) { for (const path of paths) await page.goto(path); }

// The add box shares a row with "Add" and "Cancel"; on a phone it must take its own line, or she sees
// only the last few letters of what she types.
test.describe('her own task on a 320 px phone', () => {
  test.use({ viewport: { width: 320, height: 700 } });

  test('the add box gets a whole line, not the scrap left beside the buttons', async ({ page }) => {
    await page.goto('/free-wedding-planner#your-date');
    await page.getByTestId('wedding-date').fill(iso(300));
    await page.locator('[data-testid^="dated-task-add-"]').first().click();
    const [box, row] = await page.getByTestId('dated-task-input').evaluate((el: HTMLInputElement) => [el.offsetWidth, el.closest('form')!.offsetWidth]);
    expect(box).toBeGreaterThanOrEqual(row - 1);
  });
});

// A date typed by hand passes through half-typed years on its way to the real one.
test.describe('a date typed by hand on the free planner', () => {
  test.use({ locale: 'en-US' });
  const year = String(new Date().getFullYear() + 1);
  const headline = (page: Page) => page.getByTestId('dated-plan-headline');

  test.beforeEach(async ({ page }) => {
    await page.goto('/free-wedding-planner#your-date');
    await page.getByTestId('wedding-date').focus();
    await expect(headline(page)).toContainText('Add your wedding date');
  });

  test('no "does not exist" while the year is half typed, and the finished date dates the plan', async ({ page }) => {
    for (const key of `0612${year}`) {
      await page.keyboard.press(key);
      await expect(headline(page)).not.toContainText('does not exist');
    }
    await expect(headline(page)).toContainText(`Jun 12, ${year}`);
  });

  test('leaving the box on a half-typed year says so', async ({ page }) => {
    await page.keyboard.type(`0612${year.slice(0, 3)}`);
    await expect(headline(page)).not.toContainText('does not exist');
    await page.getByTestId('wedding-date').blur();
    await expect(headline(page)).toContainText('That date does not exist');
  });

  test('a year no wedding can have still says so', async ({ page }) => {
    await page.keyboard.type('06121850');
    await expect(headline(page)).toContainText('That date does not exist');
  });

  test('30 February says so once she leaves the box', async ({ page }) => {
    await page.keyboard.type(`0230${year}`);
    await page.getByTestId('wedding-date').blur();
    await expect(page.getByTestId('date-unreadable')).toContainText('That date does not exist');
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), 'sideways scroll at 320').toBeLessThanOrEqual(320);
  });
});

test('the app page names the price and fits a small phone', async ({ page }) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/app');
    await expect(page.getByTestId('app-price')).toContainText(/\$\d+\.\d{2} per wedding/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `sideways scroll at ${width}`).toBeLessThanOrEqual(width);
  }
});

test.describe('promo-code pages: the 60-second journey and the first screen', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  for (const slug of PAGES) {
    test(`${slug}: landing to a dated plan in under 60 seconds, no account, no email`, async ({ page }) => {
      await warm(page, [`/${slug}`, '/free-wedding-planner']);
      await page.context().clearCookies();
      await page.evaluate(() => { try { localStorage.clear(); } catch {} });
      const started = Date.now();
      await page.goto(`/${slug}`);
      const h1 = (await page.getByTestId('promo-h1').innerText()).trim();
      await page.getByTestId('promo-planner-link').click();
      await page.waitForURL(/free-wedding-planner/);
      await page.getByTestId('wedding-date').fill(iso(120));
      await expect(page.getByTestId('dated-plan')).toHaveAttribute('data-state', 'future');
      const seconds = (Date.now() - started) / 1000;
      // No email field was needed to get here.
      await expect(page.getByTestId('dated-plan-headline')).toBeVisible();
      if (/60 seconds/.test(h1)) expect(seconds, `the H1 says 60 seconds, the journey took ${seconds}s`).toBeLessThanOrEqual(60);
    });

    test(`${slug}: the small disclosure is in the first screen and nothing scrolls sideways`, async ({ page }) => {
      await page.goto(`/${slug}`);
      const disclosure = page.getByTestId('promo-disclosure');
      await expect(disclosure).toBeVisible();
      await expect(disclosure).toContainText('We don’t sell');
      const box = (await disclosure.boundingBox())!;
      expect(box.y + box.height, 'disclosure ends inside the 844px first screen').toBeLessThanOrEqual(844);
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `sideways scroll at ${width}px`).toBeLessThanOrEqual(0);
      }
      // The designer's first screen at the narrowest phone: a headline of 3 lines at most, then the button.
      await page.setViewportSize({ width: 320, height: 640 });
      const lines = await page.getByTestId('promo-h1').evaluate((h) => Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight)));
      expect(lines, 'H1 lines at 320px').toBeLessThanOrEqual(3);
      const button = (await page.getByTestId('promo-planner-link').boundingBox())!;
      expect(button.y + button.height, 'the button ends inside a 320x640 first screen').toBeLessThanOrEqual(640);
      const small = (await disclosure.boundingBox())!;
      expect(small.y + small.height, 'the not-affiliated line ends inside a 320x640 first screen').toBeLessThanOrEqual(640);
      const badges = (await page.getByTestId('promo-store-badges').boundingBox())!;
      expect(badges.y + badges.height, 'the store badges end inside a 320x640 first screen').toBeLessThanOrEqual(640);
    });
  }
});

test.describe('free planner: the promo-code box stays out of the way', () => {
  for (const [width, height] of [[390, 844], [320, 640]] as const) {
    test(`at ${width}x${height} the box starts below the first screen, after the planner`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('/free-wedding-planner');
      const links = page.getByTestId('promo-links');
      await expect(links).toBeVisible();
      await expect(page.getByTestId('journey')).toBeVisible();
      const top = await links.evaluate((box) => box.getBoundingClientRect().top + window.scrollY);
      expect(top, 'the box is not on the first screen').toBeGreaterThanOrEqual(height);
      const afterSmallPrint = await links.evaluate((box) => !!(document.querySelector('[data-testid="planner-disclaimer"]')!.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING));
      expect(afterSmallPrint, 'the box comes after the planner and its small print').toBe(true);
    });
  }
});

// 23 Dec 2026: the planner's heading says what a bride types, and the first thing she can tap stays on the first screen.
test('the free planner says no account on its first screen, with something to tap under it', async ({ page }) => {
  for (const [width, height] of [[390, 844], [320, 640]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/free-wedding-planner');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Free wedding planner, no account needed');
    for (const id of ['fork-idea', 'fork-dk']) await expect(page.getByTestId(id), `${id} at ${width}x${height}`).toBeInViewport({ ratio: 1 });
    await expect(page.locator('input[type="email"]')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `sideways scroll at ${width}px`).toBeLessThanOrEqual(0);
  }
});
