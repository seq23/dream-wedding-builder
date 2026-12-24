// Clicks the one button on each preview page at 390px and reports where it lands and any console errors.
// Usage: SHELL_PATH=... node click.mjs <repo> <base-url> <path> [path...]
import { createRequire } from 'node:module';

const [repo, base, ...paths] = process.argv.slice(2);
const require = createRequire(`${repo}/package.json`);
const { chromium } = require('@playwright/test');
const browser = await chromium.launch(process.env.SHELL_PATH ? { executablePath: process.env.SHELL_PATH } : {});
for (const path of paths) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => { if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.request().method() + ' ' + new URL(r.url()).pathname); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
  await page.goto(base + path, { waitUntil: 'load', timeout: 60000 });
  await page.getByTestId('promo-planner-link').click();
  await page.waitForURL((u) => !u.pathname.endsWith('promo-code'), { timeout: 30000 });
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  const h1 = (await page.locator('h1').first().innerText()).replace(/\s+/g, ' ');
  const dateBoxes = await page.locator('input[type="date"]').count();
  console.log(path, '->', new URL(page.url()).pathname, JSON.stringify({ h1, dateBoxes, consoleErrors: errors.length }));
  for (const e of errors) console.log('   ', e);
  await page.close();
}
await browser.close();
