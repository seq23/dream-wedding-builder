// Measures and pictures each page's first screen on an already deployed preview. No local server.
// Usage: node preview-shots.mjs <repo> <base-url> <outdir> <path> [path...]
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const [repo, base, out, ...paths] = process.argv.slice(2);
const require = createRequire(`${repo}/package.json`);
const { chromium } = require('@playwright/test');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch(process.env.SHELL_PATH ? { executablePath: process.env.SHELL_PATH } : {});
for (const path of paths) {
  for (const [width, height, scheme] of [[320, 640, 'light'], [390, 844, 'light'], [390, 844, 'dark'], [1280, 900, 'light']]) {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const res = await page.goto(base + path, { waitUntil: 'load', timeout: 60000 });
    await page.waitForTimeout(1200);
    const m = { status: res.status(), errors: errors.length };
    for (const [key, id] of [['h1', 'promo-h1'], ['button', 'promo-planner-link'], ['disclosure', 'promo-disclosure']]) {
      const b = await page.getByTestId(id).boundingBox();
      m[key] = Math.round(b.y + b.height);
    }
    m.sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    console.log(path, `${width}x${height}`, scheme, JSON.stringify(m));
    await page.screenshot({ path: `${out}/${path.slice(1)}-${width}-${scheme}-first-screen.png` });
    await page.close();
  }
}
await browser.close();
