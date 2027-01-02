// A contact sheet: the pictures side by side at a small size, as a store shows them.
//   node scripts/store-shots/sheet.mjs <out.png> <thumb width> <per row> <picture>...
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const [out, width, perRow, ...files] = process.argv.slice(2);
if (!out || !Number(width) || !Number(perRow) || !files.length) { console.error('usage: sheet.mjs <out.png> <thumb width> <per row> <picture>...'); process.exit(2); }
const src = file => `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
const page_ = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:20px;background:#fff;font:13px -apple-system,sans-serif;color:#1B1F3B;width:max-content}
main{display:grid;grid-template-columns:repeat(${Number(perRow)},${Number(width)}px);gap:14px;align-items:start}
figure{margin:0}img{width:100%;display:block;border:1px solid #ddd;border-radius:8px}figcaption{padding-top:4px}
</style><main>${files.map(f => `<figure><img src="${src(f)}"><figcaption>${path.basename(f)}</figcaption></figure>`).join('')}</main>`;
const browser = await chromium.launch(process.env.DW_BROWSER_CHANNEL ? { channel: process.env.DW_BROWSER_CHANNEL } : {});
const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
await page.setContent(page_, { waitUntil: 'load' });
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log(out);
